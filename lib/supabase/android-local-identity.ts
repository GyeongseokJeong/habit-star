import type { User } from "@supabase/supabase-js";

// The SDK owns the session; the existing marker is only written after server
// verification. Neither is an online credential or proof of current server access.
export const ANDROID_AUTH_KEY = "byeolharu_android_auth_v1";
export const VERIFIED_USER_KEY = "byeolharu_verified_user";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
type StorageRead = Pick<Storage, "getItem">;

export type AndroidLocalIdentity =
  | { kind: "guest"; unchanged: () => boolean }
  | { kind: "member"; user: User; unchanged: () => boolean }
  | { kind: "unverified" };

/** Local scope selection only. A token's expiry is a network concern.
 * An absent/mismatched marker or ambiguous/corrupt session cannot select guest
 * or member storage. Never create a member scope from this result alone.
 */
export function readAndroidLocalIdentity(storage: StorageRead): AndroidLocalIdentity {
  try {
    const raw = storage.getItem(ANDROID_AUTH_KEY);
    const verified = storage.getItem(VERIFIED_USER_KEY);
    const unchanged = () => {
      try {
        return storage.getItem(ANDROID_AUTH_KEY) === raw &&
          storage.getItem(VERIFIED_USER_KEY) === verified;
      } catch { return false; }
    };
    if (raw === null && verified === null) return { kind: "guest", unchanged };
    if (raw === null || verified === null || !UUID.test(verified)) return { kind: "unverified" };
    const session = JSON.parse(raw);
    if (!session || session.user?.id !== verified ||
        typeof session.user.email_confirmed_at !== "string" || !session.user.email_confirmed_at ||
        typeof session.expires_at !== "number" || !Number.isFinite(session.expires_at) || session.expires_at <= 0 ||
        typeof session.access_token !== "string" || !session.access_token ||
        typeof session.refresh_token !== "string" || !session.refresh_token)
      return { kind: "unverified" };
    return { kind: "member", user: session.user as User, unchanged };
  } catch { return { kind: "unverified" }; }
}
