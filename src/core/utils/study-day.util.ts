// Study dates use Vietnam's UTC+07:00 calendar. Store date-only values at UTC midnight.
export function getStudyDay(now = new Date()): Date {
  const date = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  date.setUTCHours(0, 0, 0, 0);
  return date;
}
