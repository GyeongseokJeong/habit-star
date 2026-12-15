/** Selecting a clock never grants consent. Clear an alarm if its clock is removed. */
export function alarmForSelectedTime({
  time,
  current,
}: {
  isNewHabit: boolean;
  android: boolean;
  time: string;
  current: boolean;
  userToggledAlarm: boolean;
}): boolean {
  if (!time) return false;
  return current;
}
