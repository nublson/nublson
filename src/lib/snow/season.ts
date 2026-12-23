/**
 * The snow's on/off switch: 1 December to 6 January (Epiphany), inclusive, in
 * the visitor's own timezone. It repeats every year. Checked in the browser,
 * so pages stay static and nothing has to be redeployed when it ends.
 */
export function isHolidaySeason(date: Date = new Date()): boolean {
  const month = date.getMonth();
  return month === 11 || (month === 0 && date.getDate() <= 6);
}
