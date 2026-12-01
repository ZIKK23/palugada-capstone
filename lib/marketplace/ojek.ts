import example from './demo-ojek.json';

export interface DriverListing {
  id: string;
  name: string;
  description: string;
  hours: string;
  phone: string;
  active: boolean;
  demo?: boolean;
}

export const exampleDriver: DriverListing = example;

export function driverMessage(name: string) {
  return `Halo ${name}, saya ingin memesan ojek dari PALUGADA. Titik jemput saya di [lokasi], tujuan ke [tujuan]. Apakah tersedia dan berapa tarifnya?`;
}

export function driverChatLink(driver: DriverListing) {
  const phone = driver.phone.replace(/[\s+()-]/g,'').replace(/^08/,'628');
  return !driver.active || driver.demo || !/^62[0-9]{8,13}$/.test(phone)
    ? null
    : `https://wa.me/${phone}?text=${encodeURIComponent(driverMessage(driver.name))}`;
}

// ---------- Jam operasional (dipilih di admin, disimpan sebagai teks) ----------

export const OJEK_DAYS = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'] as const;
const EVERY_DAY = 'Setiap hari';

/** days: indeks OJEK_DAYS (0 = Senin), urut, tanpa duplikat. */
export interface OjekHours { allDay: boolean; open: string; close: string; days: number[] }

export const DEFAULT_OJEK_HOURS: OjekHours = { allDay: false, open: '07:00', close: '17:00', days: [0, 1, 2, 3, 4, 5, 6] };

const dayIndex = (name: string) => OJEK_DAYS.findIndex((d) => d.toLowerCase() === name.trim().toLowerCase());

/** Baca "Senin–Rabu, Jumat" / "Setiap hari" / "Sabtu-Minggu". null bila ada bagian yang tidak dikenal. */
function parseDays(text: string): number[] | null {
  const trimmed = text.trim();
  if (!trimmed || trimmed.toLowerCase() === EVERY_DAY.toLowerCase()) return [...DEFAULT_OJEK_HOURS.days];
  const days = new Set<number>();
  for (const part of trimmed.split(',')) {
    const [from, to, extra] = part.split(/\s*[-–—]\s*/);
    if (extra !== undefined) return null;
    const a = dayIndex(from);
    const b = to === undefined ? a : dayIndex(to);
    if (a < 0 || b < 0 || b < a) return null;
    for (let d = a; d <= b; d++) days.add(d);
  }
  return [...days].sort((x, y) => x - y);
}

/** [0,1,2,4] -> "Senin–Rabu, Jumat"; tujuh hari -> "Setiap hari". */
export function formatOjekDays(days: number[]): string {
  const sorted = [...new Set(days)].filter((d) => d >= 0 && d < 7).sort((x, y) => x - y);
  if (sorted.length === 7) return EVERY_DAY;
  const parts: string[] = [];
  for (let i = 0; i < sorted.length; i++) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j++;
    const run = j - i + 1;
    if (run >= 3) parts.push(`${OJEK_DAYS[sorted[i]]}–${OJEK_DAYS[sorted[j]]}`);
    else for (let k = i; k <= j; k++) parts.push(OJEK_DAYS[sorted[k]]);
    i = j;
  }
  return parts.join(', ');
}

/** Baca teks seperti "07.00–19.00, Setiap hari" atau "24 jam, Senin–Rabu, Jumat". null bila bentuknya lain. */
export function parseOjekHours(text: string): OjekHours | null {
  const [time, ...rest] = text.split(',');
  const days = parseDays(rest.join(','));
  if (!days) return null;
  if (/^\s*24\s*jam\s*$/i.test(time)) return { ...DEFAULT_OJEK_HOURS, allDay: true, days };
  const match = time.match(/^\s*(\d{1,2})[.:](\d{2})\s*[-–—]\s*(\d{1,2})[.:](\d{2})\s*$/);
  if (!match) return null;
  const pad = (h: string, m: string) => `${h.padStart(2, '0')}:${m}`;
  return { allDay: false, open: pad(match[1], match[2]), close: pad(match[3], match[4]), days };
}

export function formatOjekHours(hours: OjekHours): string {
  const time = hours.allDay ? '24 jam' : `${hours.open.replace(':', '.')}–${hours.close.replace(':', '.')}`;
  return `${time}, ${formatOjekDays(hours.days)}`;
}
