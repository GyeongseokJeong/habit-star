import { runOfflineMaintenance, type MaintenanceResult } from "./offline-maintenance";
declare global {
  interface Window {
    ByeolharuMaintenanceGate?: { allowed(): boolean; widgetAllowed(): boolean };
    __byeolharuMaintenanceStart?: (deadline: number, widgets: boolean, directPractice: boolean, reminders: boolean, exact: boolean) => void;
    __byeolharuMaintenanceResult?: MaintenanceResult;
  }
}
let started = false;
window.__byeolharuMaintenanceStart = (deadline, widgets, directPractice, reminders, exact) => {
  if (started) return;
  started = true;
  void runOfflineMaintenance({origin:window.location.origin,deadline,widgets,directPractice,reminders,exact,
    storage:localStorage,nativeAllowed:()=>window.ByeolharuMaintenanceGate?.allowed()===true,
    widgetAllowed:()=>window.ByeolharuMaintenanceGate?.widgetAllowed()===true,
  }).then(result=>{ window.__byeolharuMaintenanceResult=result; })
    .catch(()=>{window.__byeolharuMaintenanceResult={status:"error"};});
};
