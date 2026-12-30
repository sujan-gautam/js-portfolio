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

// Camera dimensions can be read without keeping a full 48/108 MP decode.
export function photoDimensions(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length >= 24 && bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71) return { width: view.getUint32(16), height: view.getUint32(20) };
  if (bytes[0] === 255 && bytes[1] === 216) {
    let offset = 2;
    while (offset + 8 < bytes.length) {
      if (bytes[offset++] !== 255) continue;
      while (bytes[offset] === 255) offset++;
      const marker = bytes[offset++];
      if (marker === 218 || marker === 217) break;
      if (marker === 1 || marker >= 208 && marker <= 215) continue;
      if (offset + 2 > bytes.length) break;
      const length = view.getUint16(offset);
      if (length < 2) break;
      if (offset + 7 <= bytes.length && [192, 193, 194, 195, 197, 198, 199, 201, 202, 203, 205, 206, 207].includes(marker)) return { width: view.getUint16(offset + 5), height: view.getUint16(offset + 3) };
      offset += length;
    }
  }
  return null;
}
