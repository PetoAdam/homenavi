import { describe, expect, it } from 'vitest';
import { extractMetricSeries, normalizeHistoryPoints, unitForHistoryMetric } from './deviceHistory';

describe('shared device history', () => {
  it('normalizes JSON payloads and extracts numeric and binary metrics', () => {
    const points = normalizeHistoryPoints([
      { ts: '2026-01-01T00:00:00Z', payload: '{"state":{"temperature":21.5,"on":"ON","battery":0}}' },
      { ts: '2026-01-01T01:00:00Z', payload: { state: { temperature: '22', on: 'OFF' } } },
      { ts: '2026-01-01T02:00:00Z', payload: '{invalid' },
    ]);
    expect(extractMetricSeries(points)).toEqual([
      { key: 'battery', kind: 'number', series: [{ ts: points[0].ts, value: 0 }] },
      { key: 'on', kind: 'boolean', series: [{ ts: points[0].ts, value: true }, { ts: points[1].ts, value: false }] },
      { key: 'temperature', kind: 'number', series: [{ ts: points[0].ts, value: 21.5 }, { ts: points[1].ts, value: 22 }] },
    ]);
  });

  it('uses capability units before the standard metric fallback', () => {
    expect(unitForHistoryMetric({ capabilities: [{ property: 'temperature', unit: '°F' }] }, 'Temperature')).toBe('°F');
    expect(unitForHistoryMetric({}, 'temperature')).toBe('°C');
    expect(unitForHistoryMetric({}, 'other')).toBe('');
  });
});
