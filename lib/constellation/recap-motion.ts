/** Start at request time, including image decode and PNG encoding. */
export function revealDuration(ms: number, reduced: boolean) {
  if (reduced || ms < 300) return 0;
  if (ms < 700) return 108;
  return ms < 1600 ? 172 : 260;
}
