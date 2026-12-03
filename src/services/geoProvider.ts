import { evaluateDemoLocation, searchDemoPlaces } from '../data/shanghaiDemoData';
import type {
  AppSettings,
  LatLng,
  LocationRawData,
  SearchPlaceSuggestion,
  Workplace,
} from '../types/rental';
import { evaluateAmapJsLocation, loadAmapJsSdk, searchAmapJsPlaces } from './amapJsAdapter';
import { evaluateAmapRestLocation, searchAmapRestPlaces } from './amapRestAdapter';
import { GeoProviderError } from './geoError';

export async function searchPlaces(
  keyword: string,
  settings: AppSettings
): Promise<SearchPlaceSuggestion[]> {
  if (settings.mode === 'demo') {
    return searchDemoPlaces(keyword);
  }
  if (settings.mode === 'jsapi') {
    return searchAmapJsPlaces(keyword, settings.amapKey, settings.amapSecurityCode);
  }
  return searchAmapRestPlaces(keyword, settings.amapKey);
}

export async function evaluateLocation(
  coord: LatLng,
  workplaces: Workplace[],
  settings: AppSettings,
  explicitName?: string,
  explicitAddress?: string
): Promise<LocationRawData> {
  const departureTime = settings.morningDepartureTime ?? '08:30';
  if (settings.mode === 'demo') {
    return evaluateDemoLocation(coord, workplaces, explicitName, explicitAddress, departureTime);
  }
  if (settings.mode === 'jsapi') {
    return evaluateAmapJsLocation(
      coord,
      workplaces,
      settings.amapKey,
      settings.amapSecurityCode,
      explicitName,
      explicitAddress,
      departureTime
    );
  }
  return evaluateAmapRestLocation(
    coord,
    workplaces,
    settings.amapKey,
    explicitName,
    explicitAddress,
    departureTime
  );
}

export async function testProviderConnection(
  settings: AppSettings
): Promise<{ ok: boolean; message: string }> {
  if (settings.mode === 'demo') {
    return {
      ok: true,
      message: '内置上海演示模式运行正常（含 16 个典型板块样本与任意点位估算）。',
    };
  }
  try {
    if (settings.mode === 'jsapi') {
      await loadAmapJsSdk(settings.amapKey, settings.amapSecurityCode);
      const list = await searchAmapJsPlaces('静安寺', settings.amapKey, settings.amapSecurityCode);
      return {
        ok: true,
        message: `高德 JS API 连通成功，搜索「静安寺」返回 ${list.length} 条真实结果。`,
      };
    }
    const list = await searchAmapRestPlaces('静安寺', settings.amapKey);
    return {
      ok: true,
      message: `高德 Web服务 (REST) 连通成功，搜索「静安寺」返回 ${list.length} 条真实结果。`,
    };
  } catch (err) {
    if (err instanceof GeoProviderError) {
      return {
        ok: false,
        message: `${err.message} ${err.suggestedAction}`,
      };
    }
    return {
      ok: false,
      message: err instanceof Error ? err.message : '未知连接异常',
    };
  }
}
