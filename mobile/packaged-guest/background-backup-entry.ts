import { runBackgroundBackup, type BackgroundBackupReport } from "./background-backup";
declare global {
  interface Window {
    ByeolharuBackgroundGate?: { allowed(): boolean; clearRejectedDisplay(): boolean };
    __byeolharuBackgroundStart?: (deadline: number) => void;
    __byeolharuBackgroundReport?: BackgroundBackupReport;
  }
}
let started = false;
window.__byeolharuBackgroundStart = deadline => {
  if (started) return;
  started = true;
  void runBackgroundBackup({
    origin: location.origin, deadline, storage: localStorage,
    nativeAllowed: () => window.ByeolharuBackgroundGate?.allowed() === true,
    clearRejectedDisplay: () => window.ByeolharuBackgroundGate?.clearRejectedDisplay() === true,
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL!,
    publishableKey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
  }).then(result => { window.__byeolharuBackgroundReport = result; })
    .catch(() => { window.__byeolharuBackgroundReport = {result:"retry",reason:"unexpected-error",requests:-1}; });
};
