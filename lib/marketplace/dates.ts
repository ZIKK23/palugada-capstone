const OFFSET = 7 * 3_600_000;

/** Tanggal WIB dalam format YYYY-MM-DD. */
export const jakartaDate = (time: number) => new Date(time + OFFSET).toISOString().slice(0,10);

/** Awal hari WIB dari YYYY-MM-DD, atau null bila bukan tanggal yang valid. */
export function jakartaStart(value: unknown): number | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const time = Date.parse(`${value}T00:00:00+07:00`);
  return Number.isFinite(time) && jakartaDate(time) === value ? time : null;
}
