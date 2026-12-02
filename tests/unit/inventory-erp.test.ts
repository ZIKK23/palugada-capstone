import { describe, expect, it } from 'vitest';
import {
  INVENTORY_ITEM_TYPES,
  INVENTORY_TYPE_LABELS,
  INVENTORY_TYPE_SHORT,
  UNIT_SUGGESTIONS,
  normalizeItemType,
} from '@/lib/marketplace/inventory';

describe('inventory ERP shared helpers', () => {
  it('supports exactly three ERP item categories with labels', () => {
    expect(INVENTORY_ITEM_TYPES).toEqual(['raw_material', 'semi_finished', 'finished_goods']);
    for (const type of INVENTORY_ITEM_TYPES) {
      expect(INVENTORY_TYPE_LABELS[type]).toBeTruthy();
      expect(INVENTORY_TYPE_SHORT[type]).toBeTruthy();
    }
  });

  it('normalizes legacy or unknown material types to raw_material', () => {
    expect(normalizeItemType('raw_material')).toBe('raw_material');
    expect(normalizeItemType('semi_finished')).toBe('semi_finished');
    expect(normalizeItemType('finished_goods')).toBe('finished_goods');
    expect(normalizeItemType(undefined)).toBe('raw_material');
    expect(normalizeItemType(null)).toBe('raw_material');
    expect(normalizeItemType('lainnya')).toBe('raw_material');
  });

  it('provides common unit suggestions including kg and lembar', () => {
    expect(UNIT_SUGGESTIONS).toContain('kg');
    expect(UNIT_SUGGESTIONS).toContain('lembar');
    expect(UNIT_SUGGESTIONS).toContain('pcs');
  });
});
