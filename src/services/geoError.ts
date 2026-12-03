import type { DataSourceMode } from '../types/rental';

export class GeoProviderError extends Error {
  readonly code: string;
  readonly mode: DataSourceMode;
  readonly suggestedAction: string;

  constructor(
    code: string,
    message: string,
    mode: DataSourceMode,
    suggestedAction: string
  ) {
    super(message);
    this.name = 'GeoProviderError';
    this.code = code;
    this.mode = mode;
    this.suggestedAction = suggestedAction;
  }
}

export function formatAmapError(
  infocode: string | undefined,
  info: string | undefined,
  mode: DataSourceMode
): GeoProviderError {
  const code = infocode || 'AMAP_UNKNOWN';
  switch (code) {
    case '10001':
      return new GeoProviderError(
        code,
        '高德 API Key 无效或已失效（INVALID_USER_KEY）。',
        mode,
        '请在「设置」中核对 Key 是否完整，或切换至内置上海演示模式。'
      );
    case '10009':
      return new GeoProviderError(
        code,
        '高德 Key 平台类型不匹配（USERKEY_PLAT_NOMATCH）：该 Key 可能不是「Web服务」类型。',
        mode,
        '若你的 Key 是「Web端(JS API)」，请在设置中切换为「高德 Web端 (JS API)」并填入安全密钥；或在高德控制台新申请一个「Web服务」Key。'
      );
    case '10021':
    case '10019':
    case '10020':
      return new GeoProviderError(
        code,
        '高德 API 调用频率或配额超限（CUQPS_HAS_EXCEEDED_THE_LIMIT）。',
        mode,
        '请稍等数秒后重试，或切换至内置上海演示模式。'
      );
    case 'INVALID_USER_SCODE':
    case '10008':
      return new GeoProviderError(
        code,
        '高德安全密钥（securityJsCode）校验失败或未配置。',
        mode,
        '请在设置中填入正确的安全密钥，或改用「Web服务 (REST)」模式。'
      );
    default:
      return new GeoProviderError(
        code,
        `高德接口返回异常 (${code}: ${info || '未知错误'})`,
        mode,
        '请检查网络连通性、Key 配置，或临时切换为内置上海演示模式。'
      );
  }
}
