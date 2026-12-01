const OFFSET = 7 * 3_600_000;

/** Tanggal WIB dalam format YYYY-MM-DD. */
export const jakartaDate = (time: number) => new Date(time + OFFSET).toISOString().slice(0,10);

/** Awal hari WIB dari YYYY-MM-DD, atau null bila bukan tanggal yang valid. */
export function jakartaStart(value: unknown): number | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const time = Date.parse(`${value}T00:00:00+07:00`);
  return Number.isFinite(time) && jakartaDate(time) === value ? time : null;
}

const DAY = 86_400_000;

/**
 * Rentang `days` hari WIB yang berakhir besok pagi: `end` = awal besok WIB,
 * `start` = `end - days * 1 hari`. Hari ini ikut dihitung. Nilai dalam ms.
 */
export function jakartaDayWindow(days: number, now: number): { start: number; end: number } {
  const end = Math.floor((now + OFFSET) / DAY) * DAY - OFFSET + DAY;
  return { start: end - days * DAY, end };
}
