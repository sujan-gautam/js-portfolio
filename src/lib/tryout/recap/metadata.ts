export function filenameDate(name: string) {
  const match = /(?:^|\D)((?:19|20)\d{2})[-_]?([01]\d)[-_]?([0-3]\d)(?:\D|$)/.exec(name);
  if (!match) return undefined;
  const stamp = `${match[1]}-${match[2]}-${match[3]}T12:00:00.000Z`, date = new Date(stamp);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === stamp.slice(0, 10) ? stamp : undefined;
}

// Camera EXIF dates have wall-clock calendar fields, often without a timezone.
// Normalize the calendar day so viewing it in another zone cannot move months.
export function calendarDay(date: Date, local: boolean) {
  return new Date(Date.UTC(local ? date.getFullYear() : date.getUTCFullYear(), local ? date.getMonth() : date.getUTCMonth(), local ? date.getDate() : date.getUTCDate(), 12)).toISOString();
}
