import { describe, expect, it } from 'vitest';
import { DEFAULT_WEIGHTS } from '../../engine/presets';
import { computeScoreReport } from '../../engine/scoring';
import { evaluateDemoLocation } from '../../data/shanghaiDemoData';
import type { CandidateHouse, Workplace } from '../../types/rental';
import {
  exportComparisonCsv,
  exportComparisonMarkdown,
  exportHousesJson,
  parseImportedHousesJson,
  sanitizeCsvCell,
} from '../exporters';

function makeCandidate(name: string, rent: number, parkingFee: number): CandidateHouse {
  const workplaces: Workplace[] = [
    {
      id: 'wp-1',
      label: '我',
      name: '陆家嘴金融城',
      coord: { lat: 31.2397, lng: 121.4998 },
      commuteMode: 'driving',
    },
  ];
  const raw = evaluateDemoLocation(
    { lat: 31.2248, lng: 121.4423 },
    workplaces,
    name,
    '静安区测试路'
  );
  return {
    id: `h-${name}`,
    customName: name,
    savedAt: '2026-12-03T12:00:00Z',
    meta: {
      monthlyRent: rent,
      monthlyParkingFee: parkingFee,
      parkingEase: 'very_easy',
      layout: '2室1厅',
      areaSqm: 70,
      notes: '朝南有电梯',
    },
    raw,
  };
}

describe('exporters & importers', () => {
  it('neutralizes CSV formula injection and includes UTF-8 BOM, merged parking cost, and transit/driving stats', () => {
    expect(sanitizeCsvCell('=SUM(A1)')).toBe('"\'=SUM(A1)"');
    expect(sanitizeCsvCell('+cmd|calc')).toBe('"\'+cmd|calc"');

    const h = makeCandidate('=HYPERLINK("http://evil")', 6000, 600);
    const report = computeScoreReport(h.raw, DEFAULT_WEIGHTS, h.meta);
    const csv = exportComparisonCsv([{ house: h, report }], DEFAULT_WEIGHTS);

    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('合计月支出(元)');
    expect(csv).toContain('性价比(0-100)');
    expect(csv).toContain('医疗绿地(10%)');
    expect(csv).toContain('噪音(10%)');
    expect(csv).toContain('户型(20%)');
    expect(csv).not.toContain('教育(');
    expect(csv).toContain('公共交通(距离/耗时/换乘)');
    expect(csv).toContain('自驾(距离/耗时)');
    expect(csv).toContain('6600');
    expect(csv).toContain('"\'=HYPERLINK(""http://evil"")"');
  });

  it('generates Markdown comparison with rent, parking fee, merged cost, and transit/driving stats', () => {
    const h = makeCandidate('静安测试苑', 7000, 500);
    const report = computeScoreReport(h.raw, DEFAULT_WEIGHTS, h.meta);
    const md = exportComparisonMarkdown([{ house: h, report }], DEFAULT_WEIGHTS, [
      {
        id: 'wp-1',
        label: '我',
        name: '陆家嘴金融城',
        coord: { lat: 31.2397, lng: 121.4998 },
        commuteMode: 'driving',
      },
    ]);

    expect(md).toContain('# 上海租房多维对比报告');
    expect(md).toContain('医疗绿地');
    expect(md).toContain('户型评分');
    expect(md).not.toContain('| 教育 |');
    expect(md).toContain('合计月支出');
    expect(md).toContain('性价比(0-100)');
    expect(md).toContain('¥7500');
    expect(md).toContain('车位充足');
    expect(md).toContain('当前按「自驾」计分');
    expect(md).toContain('公共交通');
    expect(md).toContain('自驾');
  });

  it('round-trips JSON export/import and rejects malformed inputs', () => {
    const h = makeCandidate('静安测试苑', 7000, 500);
    const json = exportHousesJson([h]);
    const parsed = parseImportedHousesJson(json);

    expect(parsed).toHaveLength(1);
    expect(parsed[0].meta.monthlyParkingFee).toBe(500);

    expect(() => parseImportedHousesJson('not-json')).toThrow();
    expect(() => parseImportedHousesJson('{"houses": []}')).toThrow();
  });
});
