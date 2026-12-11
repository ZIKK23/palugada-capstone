import { describe, expect, it } from 'vitest';
import { buildDemoDashboard } from '@/lib/marketplace/admin-decision-demo';
import { standardDecisionDates } from '@/lib/marketplace/admin-decision';

const now = Date.UTC(2026, 11, 11, 7);

describe('local dashboard demo', () => {
  it.each([7, 30, 90])('populates the %i day period', days => {
    const filters = { ...standardDecisionDates(days, now), area: '', category: '' };
    const result = buildDemoDashboard(filters, now);
    expect(result.commerce.data?.current.gmv).toBeGreaterThan(0);
    expect(result.commerce.data?.previous.gmv).toBeGreaterThan(0);
    expect(result.traffic.data?.sessions).toBeGreaterThan(0);
  });

  it('reuses the same daily transactions across the three presets', () => {
    const get = (days: number) => buildDemoDashboard({ ...standardDecisionDates(days, now), area: '', category: '' }, now);
    const seven = get(7);
    const thirty = get(30);
    const ninety = get(90);
    expect(seven.commerce.data!.current.orders).toBeLessThan(thirty.commerce.data!.current.orders);
    expect(thirty.commerce.data!.current.orders).toBeLessThan(ninety.commerce.data!.current.orders);
    const comparable = (row: NonNullable<typeof seven.commerce.data>['trend'][number]) =>
      [row.date, row.currentGmv, row.currentOrders];
    expect(seven.commerce.data!.trend.map(comparable)).toEqual(thirty.commerce.data!.trend.slice(-7).map(comparable));
    expect(seven.demoForecast).toEqual(thirty.demoForecast);
    expect(thirty.demoForecast).toEqual(ninety.demoForecast);
  });

  it('forecasts from the completed units in the latest 14 full days', () => {
    const result = buildDemoDashboard({ ...standardDecisionDates(14, now), area: '', category: '' }, now);
    const sales = new Map(result.commerce.data!.topUnits.map(row => [row.id, row.value]));
    expect(result.demoForecast.date).toBe('2026-12-12');
    for (const row of result.demoForecast.rows) {
      expect(row.sold).toBe(sales.get(row.id) ?? 0);
      expect(row.expected).toBe(Math.round(row.sold / 14 * 10) / 10);
    }
  });

  it('filters the simulated catalog and orders together', () => {
    const filters = { ...standardDecisionDates(30, now), area: 'Cibodas', category: 'minuman' };
    const result = buildDemoDashboard(filters, now);
    expect(result.catalog.active).toBe(1);
    expect(result.commerce.data?.current.orders).toBeGreaterThan(0);
    expect(result.search.map(row => row.name)).toEqual(['Kedai Kopi Kampung', 'Kopi Arabika']);
  });
});
