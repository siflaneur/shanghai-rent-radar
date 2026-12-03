export interface LatLng {
  lat: number;
  lng: number;
}

export type DimensionKey =
  | 'commute'
  | 'living'
  | 'amenities'
  | 'parking'
  | 'noise'
  | 'floorplan';

export type WeightConfig = Record<DimensionKey, number>;

export type DataSourceMode = 'rest' | 'jsapi' | 'demo';

export type WeightPresetId = 'commuter' | 'driver' | 'couple' | 'comfort' | 'balanced';

export type ParkingEase = 'very_easy' | 'moderate' | 'hard' | 'very_hard';

export type FloorTier = 'low' | 'mid' | 'high' | 'top';

export type BuildingType = 'elevator_high_rise' | 'low_rise_walkup';

export type CommuteMode = 'transit' | 'driving';

export interface Workplace {
  id: string;
  label: string;
  name: string;
  address?: string;
  coord: LatLng;
  commuteMode: CommuteMode;
  departureTime?: MorningDepartureTime;
}

export type PoiCategory =
  | 'metro'
  | 'convenience'
  | 'restaurant'
  | 'fresh_market'
  | 'mall'
  | 'cafe'
  | 'gym'
  | 'cinema'
  | 'pharmacy'
  | 'community_hospital'
  | 'tier3_hospital'
  | 'park'
  | 'major_park'
  | 'parking'
  | 'ev_charging';

export interface PoiItem {
  id: string;
  name: string;
  category: PoiCategory;
  distance: number; // straight-line meters
  coord: LatLng;
  address?: string;
  linesText?: string; // e.g. "2号线;7号线;14号线"
  typeText?: string;
}

export type MorningDepartureTime = '07:30' | '08:00' | '08:30' | '09:00' | '09:30';

export type DrivingPeakSource =
  | 'amap_etd_v4'
  | 'amap_live_peak'
  | 'amap_v3_segment'
  | 'demo_segment';

export type CommuteDirectionType =
  | 'inbound_cbd'
  | 'cross_city'
  | 'reverse_outbound'
  | 'suburban_local';

export interface TransitRouteStats {
  distanceMeters: number;
  durationMinutes: number;
  walkingMeters: number;
  transfers: number;
  fareYuan?: number;
  bikeMinutes?: number;
  departureTime?: MorningDepartureTime;
}

export interface DrivingRouteStats {
  distanceMeters: number;
  durationMinutes: number;
  freeFlowMinutes?: number;
  morningPeakMinutes?: number;
  peakMultiplier?: number;
  congestedRoads?: string[];
  congestedSharePct?: number;
  directionType?: CommuteDirectionType;
  peakSource?: DrivingPeakSource;
  departureTime?: MorningDepartureTime;
  tollsYuan?: number;
  trafficLights?: number;
}

export interface CommuteLeg {
  workplaceId: string;
  workplaceLabel: string;
  workplaceName: string;
  mode: CommuteMode;
  distanceMeters: number;
  durationMinutes: number;
  walkingMeters: number;
  transfers: number;
  transit?: TransitRouteStats;
  driving?: DrivingRouteStats;
  summary: string;
}

export type RiskType =
  | 'elevated_metro'
  | 'maglev'
  | 'metro_depot'
  | 'metro_exit_near'
  | 'elevated_road'
  | 'railway'
  | 'flight_path'
  | 'substation'
  | 'waste_facility'
  | 'logistics';

export type RiskSeverity = 'high' | 'medium' | 'low';

export interface RiskCandidate {
  id: string;
  name: string;
  type: RiskType;
  distance: number;
  coord: LatLng;
  note?: string;
}

export interface RiskFactor {
  id: string;
  name: string;
  type: RiskType;
  category: 'noise' | 'env';
  severity: RiskSeverity;
  distance: number;
  deduction: number;
  advice: string;
  coord?: LatLng;
}

export interface SubMetricScore {
  label: string;
  score: number; // 0-100
  detail: string;
}

export interface DimensionScore {
  key: DimensionKey;
  label: string;
  score: number; // 0-100
  summary: string;
  subMetrics: SubMetricScore[];
  matchedPois: PoiItem[];
}

export interface LocationRawData {
  id: string;
  name: string;
  address: string;
  district?: string;
  coord: LatLng;
  sourceMode: DataSourceMode;
  fetchedAt: string;
  nearestMetroWalkMeters: number | null;
  nearestMetroWalkMinutes: number | null;
  commuteLegs: CommuteLeg[];
  pois: Record<PoiCategory, PoiItem[]>;
  rawRiskCandidates: RiskCandidate[];
}

export type ScoreGrade = 'S' | 'A' | 'B' | 'C' | 'D';

export interface ValueBreakdown {
  score: number; // 0-100 normalized value score
  grade: ScoreGrade;
  label: string;
  targetBudget: number;
  effectiveCost: number;
  budgetDiff: number; // effectiveCost - targetBudget (<0 = saved, >0 = over)
  priceScore: number; // 0-100 budget competitiveness
  cappedByQuality: boolean;
  unitPricePerSqm: number | null;
}

export interface ScoreReport {
  locationId: string;
  name: string;
  address: string;
  district?: string;
  coord: LatLng;
  sourceMode: DataSourceMode;
  baseScore: number; // weighted before risk deduction (0-100)
  totalRiskDeduction: number; // 0-15
  finalScore: number; // 0-100 integer
  grade: ScoreGrade;
  monthlyRent: number | null;
  monthlyParkingFee: number | null;
  effectiveMonthlyCost: number | null;
  parkingEase: ParkingEase | null;
  floorTier: FloorTier | null;
  buildingType?: BuildingType | null;
  valueIndex: number | null; // 0-100 normalized budget-anchored value score
  valueBreakdown: ValueBreakdown | null;
  weights: WeightConfig;
  dimensions: Record<DimensionKey, DimensionScore>;
  risks: RiskFactor[];
  nearestMetro: PoiItem | null;
  nearestMetroWalkMeters: number | null;
  nearestMetroWalkMinutes: number | null;
  commuteLegs: CommuteLeg[];
}

export interface FloorplanRating {
  orientation?: 'south_bright' | 'east_west' | 'north_dark';
  layoutQuality?: 'square_good' | 'normal' | 'odd_compact';
  elevatorFloor?: 'elevator_good' | 'stairs_low' | 'stairs_high';
  decoration?: 'modern_clean' | 'basic_clean' | 'old_worn';
  spaceComfort?: 'spacious' | 'adequate' | 'cramped';
  manualScore?: number;
}

export interface HouseMeta {
  monthlyRent?: number;
  monthlyParkingFee?: number;
  parkingEase?: ParkingEase;
  buildingType?: BuildingType;
  floorTier?: FloorTier;
  floorplanRating?: FloorplanRating;
  layout?: string;
  areaSqm?: number;
  floorInfo?: string;
  notes?: string;
}

export interface CandidateHouse {
  id: string;
  customName: string;
  savedAt: string;
  meta: HouseMeta;
  raw: LocationRawData;
}

export interface BrandPreferences {
  customCoffeeBrands?: string[];
  customSupermarketBrands?: string[];
}

export interface AppSettings {
  mode: DataSourceMode;
  amapKey: string;
  amapSecurityCode: string;
  includeRiskDeduction: boolean;
  customCoffeeBrands?: string[];
  customSupermarketBrands?: string[];
  morningDepartureTime?: MorningDepartureTime;
  targetMonthlyBudget?: number;
}

export interface SearchPlaceSuggestion {
  id: string;
  name: string;
  address: string;
  district?: string;
  coord: LatLng;
  sourceMode: DataSourceMode;
}
