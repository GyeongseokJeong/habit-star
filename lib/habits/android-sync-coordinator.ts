/** Foreground-only scheduling policy for a single active member repository.
 * The persisted Outbox, not this in-memory timer, is the source of truth.
 * No network, storage, authentication or UI APIs are owned by this class. */
export const ANDROID_SYNC_POLICY = {
  batchMs: 15_000,
  idleMs: 15 * 60_000,
  resumeMs: 2 * 60_000,
  lockRetryMs: 15_000,
  retryBaseMs: 30_000,
  retryMaxMs: 15 * 60_000,
} as const;

export type SyncAttempt =
  | { status: "completed"; pending: boolean }
  | { status: "skipped" }
  | { status: "failed"; error: string };
type Options = {
  run: (manual: boolean) => Promise<SyncAttempt>;
  online: () => boolean;
  foreground: () => boolean;
  active: () => boolean;
  offlineManual: () => void;
  clock?: () => number;
  wallClock?: () => number;
  random?: () => number;
};
const NEVER = Infinity;

export class AndroidSyncCoordinator {
  private stopped = false;
  private timer?: ReturnType<typeof setTimeout>;
  private running?: Promise<void>;
  private due = NEVER;
  private idleDue = NEVER;
  private retryAt = 0;
  private failures = 0;
  private lastAttempt = -NEVER;
  private wasOnline: boolean;
  private connectionEpoch = 0;
  private suspendedMs = 0;
  private backgroundSince?: { elapsed: number; wall: number };
  private readonly elapsedNow: () => number;
  private readonly random: () => number;
  private readonly wallNow: () => number;
  constructor(private readonly options: Options) {
    this.elapsedNow = options.clock ?? (() => performance.now());
    this.random = options.random ?? Math.random;
    this.wallNow = options.wallClock ?? Date.now;
    this.wasOnline = options.online();
    if (!options.foreground()) this.beginBackground();
  }
  private beginBackground() {
    this.backgroundSince ??= {elapsed: this.elapsedNow(), wall: this.wallNow()};
  }
  /** Use one monotonic scheduling timeline. WebView elapsed time may stop
   * during suspend. Only account for missing positive wall elapsed while
   * backgrounded, and consume each interval once (including deadlines
   * created during an in-flight attempt's background completion).
   * Foreground clock changes and duplicate resume events cannot move it. */
  private now() {
    const elapsed = this.elapsedNow();
    if (this.backgroundSince) {
      const wall = this.wallNow();
      this.suspendedMs += Math.max(0, wall - this.backgroundSince.wall -
        (elapsed - this.backgroundSince.elapsed));
      this.backgroundSince = {elapsed, wall};
    }
    return elapsed + this.suspendedMs;
  }
  private eligible() {
    return !this.stopped && this.options.active() &&
      this.options.online() && this.options.foreground();
  }
  private clearTimer() {
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = undefined;
  }
  stop() {
    this.stopped = true;
    this.clearTimer();
  }
  /** Initial hydration and existing member reopening are both prompt. */
  start() {
    if (this.stopped) return;
    this.due = Math.min(this.due, this.now());
    this.arm();
  }
  /** Fixed window from the first durable change, not a sliding debounce.
   * Sustained editing cannot starve uploads, and no operation is coalesced
   * destructively: only requests are grouped. */
  changed() {
    if (this.stopped) return;
    this.due = Math.min(this.due, this.now() + ANDROID_SYNC_POLICY.batchMs);
    this.arm();
  }
  connectivityChanged() {
    const online = this.options.online();
    if (online && !this.wasOnline) {
      this.connectionEpoch++;
      // One real reconnect may override temporary backoff, not a terminal
      // authorization/invalid-operation failure. Repeated online events cannot.
      if (this.retryAt !== NEVER) {
        this.retryAt = 0;
        this.due = Math.min(this.due, this.now());
      }
    }
    this.wasOnline = online;
    this.arm();
  }
  foregroundChanged() {
    if (!this.options.foreground()) this.beginBackground();
    else {
      const now = this.now();
      this.backgroundSince = undefined;
      if (now - this.lastAttempt >= ANDROID_SYNC_POLICY.resumeMs)
        this.due = Math.min(this.due, now);
    }
    this.arm();
  }
  /** Explicit user action bypasses timing/backoff, but never offline/hidden,
   * and joins rather than duplicates an in-flight attempt. */
  async manual() {
    if (this.stopped || !this.options.active()) return;
    if (!this.options.online()) {
      this.options.offlineManual();
      return;
    }
    if (!this.options.foreground()) return;
    return this.running ?? this.launch(true);
  }
  private arm() {
    this.clearTimer();
    if (!this.eligible() || this.running) return;
    const at = Math.max(this.retryAt, Math.min(this.due, this.idleDue));
    if (!Number.isFinite(at)) return;
    this.timer = setTimeout(() => {
      this.timer = undefined;
      if (this.eligible()) void this.launch(false);
    }, Math.max(0, at - this.now()));
  }
  private launch(manual: boolean): Promise<void> {
    if (!this.eligible()) return Promise.resolve();
    if (this.running) return this.running;
    this.clearTimer();
    this.due = this.idleDue = NEVER;
    this.lastAttempt = this.now();
    const connectionEpoch = this.connectionEpoch;
    const task = async () => {
      let outcome: SyncAttempt;
      try { outcome = this.eligible() ? await this.options.run(manual) : {status:"skipped"}; }
      catch { outcome = {status:"failed",error:"sync_failed"}; }
      if (this.stopped || !this.options.active()) return;
      const now = this.now();
      if (outcome.status === "completed") {
        this.failures = 0;
        this.retryAt = 0;
        this.idleDue = now + ANDROID_SYNC_POLICY.idleMs;
        // >100 operations, or an edit during the final pull, must get another
        // turn. Conflict-only queues do not cause a busy retry loop.
        if (outcome.pending)
          this.due = Math.min(this.due, now + ANDROID_SYNC_POLICY.batchMs);
      } else if (outcome.status === "skipped" || outcome.error === "sync_deferred") {
        // Another tab/import owns the account lock (or foreground was lost).
        // Do not report success, or repeatedly hammer that lock.
        this.due = Math.min(this.due, now + ANDROID_SYNC_POLICY.lockRetryMs);
        this.retryAt = now + ANDROID_SYNC_POLICY.lockRetryMs;
      } else {
        this.failures++;
        const terminal = /auth_required|invalid_|operation_id_reused/.test(outcome.error);
        // A transient failure from an older connection must not overwrite
        // the one immediate retry earned by a real reconnect. The next
        // attempt captures the new epoch; failures there back off normally.
        if (terminal) this.retryAt = NEVER;
        else if (connectionEpoch !== this.connectionEpoch) this.retryAt = 0;
        else this.retryAt = now + Math.min(ANDROID_SYNC_POLICY.retryMaxMs,
          ANDROID_SYNC_POLICY.retryBaseMs * 2 ** Math.min(this.failures - 1, 6) *
            (0.8 + this.random() * 0.4));
        this.due = Math.min(this.due, now);
      }
    };
    const promise = Promise.resolve().then(task).finally(() => {
      if (this.running === promise) this.running = undefined;
      this.arm();
    });
    this.running = promise;
    return promise;
  }
}
