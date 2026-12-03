import { DIMENSION_META, PARKING_EASE_META, getFloorTierMeta } from '../engine/presets';
import { formatDistanceKm } from '../engine/scoring';
import type {
  CandidateHouse,
  DimensionKey,
  ScoreReport,
  WeightConfig,
  Workplace,
} from '../types/rental';
import { isValidCandidateHouse } from './storage';

export interface ScoredCandidate {
  house: CandidateHouse;
  report: ScoreReport;
}

export function sanitizeCsvCell(value: string | number | null | undefined): string {
  const raw = value == null ? '' : String(value);
  // Prevent CSV formula injection in Excel/Sheets
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  const escaped = neutralized.replace(/"/g, '""');
  return `"${escaped}"`;
}

export function exportComparisonCsv(
  items: ScoredCandidate[],
  weights: WeightConfig
): string {
  const headers = [
    '房源名称',
    '行政区',
    '地址',
    '月租(元)',
    '月停车费(元)',
    '合计月支出(元)',
    '小区停车便利度',
    '楼层档位',
    '户型',
    '面积(㎡)',
    '综合分',
    '评级',
    '性价比(0-100)',
    `通勤(${Math.round(weights.commute)}%)`,
    `生活(${Math.round(weights.living)}%)`,
    `医疗绿地(${Math.round(weights.amenities)}%)`,
    `停车(${Math.round(weights.parking)}%)`,
    `噪音(${Math.round(weights.noise)}%)`,
    `户型(${Math.round(weights.floorplan)}%)`,
    '最近地铁站',
    '地铁步行(m)',
    '计分通勤方式',
    '公共交通(距离/耗时/换乘)',
    '自驾(距离/耗时)',
    '避坑扣分',
    '噪音/避坑提示',
    '看房备注',
  ];

  const rows = items.map(({ house, report }) => {
    const modeText = report.commuteLegs.length
      ? report.commuteLegs
          .map((l) => `${l.workplaceLabel}:${l.mode === 'driving' ? '自驾' : '公共交通'}`)
          .join('; ')
      : '未设置公司地址';
    const transitText = report.commuteLegs.length
      ? report.commuteLegs
          .map((l) =>
            l.transit
              ? `${l.workplaceLabel}:${formatDistanceKm(l.transit.distanceMeters)}/${l.transit.durationMinutes}分(${l.transit.transfers}换乘·¥${l.transit.fareYuan ?? 3}·步${l.transit.walkingMeters}m)`
              : `${l.workplaceLabel}:暂无`
          )
          .join('; ')
      : '';
    const drivingText = report.commuteLegs.length
      ? report.commuteLegs
          .map((l) =>
            l.driving
              ? `${l.workplaceLabel}:${formatDistanceKm(l.driving.distanceMeters)}/早高峰${l.driving.morningPeakMinutes ?? l.driving.durationMinutes}分(畅通${l.driving.freeFlowMinutes ?? l.driving.durationMinutes}分${l.driving.congestedRoads?.length ? `·经${l.driving.congestedRoads.join('/')}` : ''})`
              : `${l.workplaceLabel}:暂无`
          )
          .join('; ')
      : '';
    const riskText = report.risks.length
      ? report.risks.map((r) => `${r.name}(${r.distance}m,-${r.deduction}分)`).join('; ')
      : '无明显避坑项';
    const parkingLabel = house.meta.parkingEase
      ? PARKING_EASE_META[house.meta.parkingEase].shortLabel
      : '按周边估算';

    const floorLabel = house.meta.floorTier
      ? `${house.meta.buildingType === 'low_rise_walkup' ? '多层/' : ''}${getFloorTierMeta(house.meta.floorTier, house.meta.buildingType).shortLabel}`
      : '';

    return [
      house.customName,
      house.raw.district ?? '',
      house.raw.address,
      house.meta.monthlyRent ?? '',
      house.meta.monthlyParkingFee ?? '',
      report.effectiveMonthlyCost ?? '',
      parkingLabel,
      floorLabel,
      house.meta.layout ?? '',
      house.meta.areaSqm ?? '',
      report.finalScore,
      report.grade,
      report.valueBreakdown
        ? `${report.valueBreakdown.score}分(${report.valueBreakdown.grade}${report.valueBreakdown.label})`
        : report.valueIndex ?? '',
      report.dimensions.commute.score,
      report.dimensions.living.score,
      report.dimensions.amenities.score,
      report.dimensions.parking.score,
      report.dimensions.noise.score,
      report.dimensions.floorplan.score,
      report.nearestMetro?.name ?? '1.5km内无地铁',
      report.nearestMetroWalkMeters ?? '',
      modeText,
      transitText,
      drivingText,
      report.totalRiskDeduction,
      riskText,
      house.meta.notes ?? '',
    ]
      .map(sanitizeCsvCell)
      .join(',');
  });

  // Prefix UTF-8 BOM for clean Chinese display in Excel on Windows
  return '\uFEFF' + [headers.map(sanitizeCsvCell).join(','), ...rows].join('\r\n');
}

export function exportComparisonMarkdown(
  items: ScoredCandidate[],
  weights: WeightConfig,
  workplaces: Workplace[]
): string {
  const dimKeys: DimensionKey[] = ['commute', 'living', 'amenities', 'parking', 'noise', 'floorplan'];
  const weightLine = dimKeys
    .map((k) => `${DIMENSION_META[k].shortLabel} ${Math.round(weights[k])}%`)
    .join(' / ');
  const wpLine = workplaces.length
    ? workplaces
        .map(
          (w) =>
            `${w.label}：${w.name}（${w.commuteMode === 'driving' ? '自驾' : '公共交通'}）`
        )
        .join('；')
    : '未设置（按地铁步行与线路数评估）';

  const lines: string[] = [
    '# 上海租房多维对比报告',
    '',
    `- 生成时间：${new Date().toLocaleString('zh-CN')}`,
    `- 当前权重：${weightLine}`,
    `- 目标通勤地点：${wpLine}`,
    '',
    '## 候选房源总览表',
    '',
    '| 房源 | 月租 | 停车费 | 合计月支出 | 综合分 | 等级 | 性价比(0-100) | 通勤 | 生活 | 医疗绿地 | 停车 | 噪音 | 户型 | 最近地铁 | 避坑扣分 |',
    '| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- | :---: |',
  ];

  for (const { house, report } of items) {
    const rent = house.meta.monthlyRent ? `¥${house.meta.monthlyRent}` : '-';
    const parkFee = house.meta.monthlyParkingFee ? `¥${house.meta.monthlyParkingFee}` : '-';
    const totalCost = report.effectiveMonthlyCost ? `**¥${report.effectiveMonthlyCost}**` : '-';
    const val = report.valueBreakdown
      ? `${report.valueBreakdown.score}分(${report.valueBreakdown.grade}${report.valueBreakdown.label})`
      : report.valueIndex != null
        ? `${report.valueIndex}`
        : '-';
    const metro = report.nearestMetro
      ? `${report.nearestMetro.name}(${report.nearestMetroWalkMeters ?? '-'}m)`
      : '无';
    lines.push(
      `| ${house.customName} | ${rent} | ${parkFee} | ${totalCost} | **${report.finalScore}** | ${report.grade} | ${val} | ${report.dimensions.commute.score} | ${report.dimensions.living.score} | ${report.dimensions.amenities.score} | ${report.dimensions.parking.score} | ${report.dimensions.noise.score} | ${report.dimensions.floorplan.score} | ${metro} | -${report.totalRiskDeduction} |`
    );
  }

  lines.push('', '## 分房源明细与避坑提示', '');
  for (const { house, report } of items) {
    const parkEaseText = house.meta.parkingEase
      ? PARKING_EASE_META[house.meta.parkingEase].shortLabel
      : '周边自动估算';
    lines.push(`### ${house.customName}（${report.finalScore} 分 · ${report.grade} 级）`);
    lines.push(`- 地址：${house.raw.address}`);
    if (house.meta.monthlyRent || house.meta.monthlyParkingFee || house.meta.layout || house.meta.areaSqm || house.meta.floorTier) {
      const floorText = house.meta.floorTier
        ? `${house.meta.buildingType === 'low_rise_walkup' ? '多层/' : ''}${getFloorTierMeta(house.meta.floorTier, house.meta.buildingType).shortLabel}`
        : '未指定楼层';
      lines.push(
        `- 房源与停车成本：${house.meta.monthlyRent ? `月租 ¥${house.meta.monthlyRent}` : '未填月租'} · ${house.meta.monthlyParkingFee ? `停车费 ¥${house.meta.monthlyParkingFee}/月` : '停车费 ¥0/未填'} · ${report.effectiveMonthlyCost ? `合计月支出 ¥${report.effectiveMonthlyCost}` : '未计算合计支出'} · 停车便利度「${parkEaseText}」 · ${floorText} · ${house.meta.layout || '未填户型'} · ${house.meta.areaSqm ? `${house.meta.areaSqm}㎡` : '未填面积'}`
      );
    }
    lines.push(`- 户型评分：${report.dimensions.floorplan.summary}`);
    if (report.commuteLegs.length) {
      for (const l of report.commuteLegs) {
        const modeLabel = l.mode === 'driving' ? '自驾' : '公共交通';
        const transitStr = l.transit
          ? `公共交通 ${formatDistanceKm(l.transit.distanceMeters)} / ${l.transit.durationMinutes}分钟（换乘${l.transit.transfers}次·票价¥${l.transit.fareYuan ?? 3}·步行${l.transit.walkingMeters}m${l.transit.bikeMinutes ? `/骑行${l.transit.bikeMinutes}分` : ''}）`
          : '公共交通暂无';
        const drivingStr = l.driving
          ? `自驾 ${formatDistanceKm(l.driving.distanceMeters)} / 早高峰约${l.driving.morningPeakMinutes ?? l.driving.durationMinutes}分钟（畅通${l.driving.freeFlowMinutes ?? l.driving.durationMinutes}分${l.driving.congestedRoads?.length ? `·途经${l.driving.congestedRoads.join('、')}` : '·无核心拥堵'}）`
          : '自驾暂无';
        lines.push(
          `- 通勤统计（${l.workplaceLabel} · ${l.workplaceName}，当前按「${modeLabel}」计分）：${transitStr}；${drivingStr}`
        );
      }
    }
    if (report.risks.length) {
      lines.push(
        `- 300m 噪音/避坑项：${report.risks.map((r) => `${r.name} [${r.distance}m, -${r.deduction}分]`).join('；')}`
      );
    } else {
      lines.push('- 300m 噪音/避坑项：未检测到高架/高架轨交/铁路/变电站等高风险设施');
    }
    if (house.meta.notes) {
      lines.push(`- 看房备注：${house.meta.notes}`);
    }
    lines.push('');
  }

  return lines.join('\n');
}

export function exportHousesJson(houses: CandidateHouse[]): string {
  return JSON.stringify(
    {
      schema: 'shanghai-rent-radar-v1',
      exportedAt: new Date().toISOString(),
      houses,
    },
    null,
    2
  );
}

export function parseImportedHousesJson(jsonText: string): CandidateHouse[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('JSON 格式无效，请检查导入文件内容。');
  }

  let list: unknown[] = [];
  if (Array.isArray(parsed)) {
    list = parsed;
  } else if (
    parsed &&
    typeof parsed === 'object' &&
    Array.isArray((parsed as { houses?: unknown[] }).houses)
  ) {
    list = (parsed as { houses: unknown[] }).houses;
  } else {
    throw new Error('导入文件缺少有效的房源列表字段（houses）。');
  }

  const valid = list.filter(isValidCandidateHouse);
  if (valid.length === 0) {
    throw new Error('导入文件中没有符合规范的房源数据。');
  }
  return valid;
}

export function triggerDownload(
  filename: string,
  content: string,
  mimeType: string
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
