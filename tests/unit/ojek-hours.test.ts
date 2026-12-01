import { describe, expect, it } from 'vitest';
import { formatOjekDays, formatOjekHours, parseOjekHours, type OjekHours } from '@/lib/marketplace/ojek';

const ALL = [0, 1, 2, 3, 4, 5, 6];

describe('jam operasional Ojek', () => {
  it('membaca teks lama dan teks bentuk baru', () => {
    expect(parseOjekHours('06.00-20.00')).toEqual({ allDay: false, open: '06:00', close: '20:00', days: ALL });
    expect(parseOjekHours('07.00-19.00, setiap hari')?.days).toEqual(ALL);
    expect(parseOjekHours('08.00-17.00, Senin-Sabtu')?.days).toEqual([0, 1, 2, 3, 4, 5]);
    expect(parseOjekHours('24 jam, Sabtu–Minggu')).toMatchObject({ allDay: true, days: [5, 6] });
    expect(parseOjekHours('7:30 - 9:05, Senin–Rabu, Jumat')).toMatchObject({ open: '07:30', close: '09:05', days: [0, 1, 2, 4] });
  });

  it('teks yang tidak dikenal menghasilkan null', () => {
    expect(parseOjekHours('Pagi sampai sore')).toBeNull();
    expect(parseOjekHours('07.00-17.00, Hari libur')).toBeNull();
    expect(parseOjekHours('07.00-17.00, Minggu-Senin')).toBeNull();
  });

  it('meringkas hari yang dipilih', () => {
    expect(formatOjekDays(ALL)).toBe('Setiap hari');
    expect(formatOjekDays([0, 1, 2, 3, 4, 5])).toBe('Senin–Sabtu');
    expect(formatOjekDays([5, 6])).toBe('Sabtu, Minggu');
    expect(formatOjekDays([4, 0, 2, 1])).toBe('Senin–Rabu, Jumat');
    expect(formatOjekDays([0, 2, 4])).toBe('Senin, Rabu, Jumat');
  });

  it('format lalu baca kembali menghasilkan pilihan yang sama', () => {
    const samples: OjekHours[] = [
      { allDay: false, open: '07:30', close: '21:00', days: [0, 1, 2, 3, 4] },
      { allDay: false, open: '05:00', close: '22:00', days: [0, 2, 4, 6] },
      { allDay: true, open: '07:00', close: '17:00', days: [5, 6] },
    ];
    for (const h of samples) expect(parseOjekHours(formatOjekHours(h))).toEqual(h);
    expect(formatOjekHours(samples[0])).toBe('07.30–21.00, Senin–Jumat');
  });
});
