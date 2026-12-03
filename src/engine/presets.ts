import type {
  BuildingType,
  DimensionKey,
  FloorTier,
  FloorplanRating,
  ParkingEase,
  WeightConfig,
  WeightPresetId,
  Workplace,
} from '../types/rental';

export const DIMENSION_META: Record<
  DimensionKey,
  { label: string; shortLabel: string; color: string; description: string }
> = {
  commute: {
    label: '通勤交通',
    shortLabel: '通勤',
    color: '#2563eb',
    description: '地铁步行距离、周边线路数、及到公司门到门耗时与换乘',
  },
  living: {
    label: '生活周边',
    shortLabel: '生活',
    color: '#ea580c',
    description: '3.5km商场分级 + 1km品牌商超/500m菜场 + 500m咖啡奶茶品牌 + 便利餐饮 + 1.5km健身影院',
  },
  amenities: {
    label: '医疗绿地',
    shortLabel: '医疗绿地',
    color: '#059669',
    description: '1.5km社区医院 / 3km三甲医院 + 1km社区公园 / 2km大型公园绿道（药店走外卖不单列）',
  },
  parking: {
    label: '停车便利',
    shortLabel: '停车',
    color: '#0891b2',
    description: '小区车位充裕度（可手动标注）+ 周边 300m 车库 + 1km 新能源充电/快充站',
  },
  noise: {
    label: '噪音环境',
    shortLabel: '噪音',
    color: '#e11d48',
    description: '300m 内高架/地面地铁、磁悬浮、城市高架、铁路、飞机航道及商圈喧嚣综合安静度',
  },
  floorplan: {
    label: '户型评分',
    shortLabel: '户型',
    color: '#7c3aed',
    description: '采光朝向、格局方正、电梯楼层、装修家电与空间阳台综合评估（支持手动直输）',
  },
};

export interface FloorplanCriterionOption<T extends string> {
  value: T;
  label: string;
  shortLabel: string;
  score: number;
}

export const FLOORPLAN_CRITERIA: {
  orientation: {
    label: string;
    maxScore: number;
    defaultScore: number;
    options: FloorplanCriterionOption<NonNullable<FloorplanRating['orientation']>>[];
  };
  layoutQuality: {
    label: string;
    maxScore: number;
    defaultScore: number;
    options: FloorplanCriterionOption<NonNullable<FloorplanRating['layoutQuality']>>[];
  };
  elevatorFloor: {
    label: string;
    maxScore: number;
    defaultScore: number;
    options: FloorplanCriterionOption<NonNullable<FloorplanRating['elevatorFloor']>>[];
  };
  decoration: {
    label: string;
    maxScore: number;
    defaultScore: number;
    options: FloorplanCriterionOption<NonNullable<FloorplanRating['decoration']>>[];
  };
  spaceComfort: {
    label: string;
    maxScore: number;
    defaultScore: number;
    options: FloorplanCriterionOption<NonNullable<FloorplanRating['spaceComfort']>>[];
  };
} = {
  orientation: {
    label: '采光朝向',
    maxScore: 30,
    defaultScore: 21,
    options: [
      { value: 'south_bright', label: '朝南 / 南北通透 (30分)', shortLabel: '朝南通透', score: 30 },
      { value: 'east_west', label: '朝东 / 朝西·有采光 (20分)', shortLabel: '东西向有光', score: 20 },
      { value: 'north_dark', label: '朝北 / 暗房挡光 (8分)', shortLabel: '朝北偏暗', score: 8 },
    ],
  },
  layoutQuality: {
    label: '户型格局',
    maxScore: 25,
    defaultScore: 18,
    options: [
      { value: 'square_good', label: '方正紧凑·动静分离 (25分)', shortLabel: '格局方正', score: 25 },
      { value: 'normal', label: '中规中矩·无硬伤 (17分)', shortLabel: '格局一般', score: 17 },
      { value: 'odd_compact', label: '奇葩户型 / 隔断狭长 (6分)', shortLabel: '格局较差', score: 6 },
    ],
  },
  elevatorFloor: {
    label: '电梯楼层',
    maxScore: 20,
    defaultScore: 14,
    options: [
      { value: 'elevator_good', label: '电梯房·楼层采光佳 (20分)', shortLabel: '电梯好楼层', score: 20 },
      { value: 'stairs_low', label: '步梯低楼层 / 电梯低层 (14分)', shortLabel: '步梯低层', score: 14 },
      { value: 'stairs_high', label: '无电梯高楼层 (5分)', shortLabel: '无电梯爬楼', score: 5 },
    ],
  },
  decoration: {
    label: '装修家电',
    maxScore: 15,
    defaultScore: 10,
    options: [
      { value: 'modern_clean', label: '精装新净·家电齐全 (15分)', shortLabel: '精装齐全', score: 15 },
      { value: 'basic_clean', label: '简装整洁·可拎包入住 (10分)', shortLabel: '简装整洁', score: 10 },
      { value: 'old_worn', label: '老破旧·设施陈旧 (3分)', shortLabel: '老旧设施', score: 3 },
    ],
  },
  spaceComfort: {
    label: '空间阳台',
    maxScore: 10,
    defaultScore: 7,
    options: [
      { value: 'spacious', label: '带独立阳台·储物足 (10分)', shortLabel: '带阳台宽敞', score: 10 },
      { value: 'adequate', label: '空间够用·晾晒尚可 (6分)', shortLabel: '空间够用', score: 6 },
      { value: 'cramped', label: '偏拥挤·无阳台难晾晒 (2分)', shortLabel: '拥挤无阳台', score: 2 },
    ],
  },
};

export const PARKING_EASE_META: Record<
  ParkingEase,
  { label: string; shortLabel: string; score: number; description: string }
> = {
  very_easy: {
    label: '固定/充足车位 (95分)',
    shortLabel: '车位充足',
    score: 95,
    description: '地下车库或固定车位，随到随停',
  },
  moderate: {
    label: '一般·晚归略紧张 (72分)',
    shortLabel: '略紧张',
    score: 72,
    description: '有车位，但高峰/晚归需要找车位',
  },
  hard: {
    label: '较难·先到先得 (40分)',
    shortLabel: '停车较难',
    score: 40,
    description: '老小区地面抢位，常需停到周边停车场',
  },
  very_hard: {
    label: '极难·基本无位 (15分)',
    shortLabel: '基本无位',
    score: 15,
    description: '小区内部无车位，只能停较远商业车库',
  },
};

export const BUILDING_TYPE_META: Record<
  BuildingType,
  { label: string; shortLabel: string; description: string }
> = {
  elevator_high_rise: {
    label: '电梯小高层 / 高层 (7层+)',
    shortLabel: '电梯高层',
    description: '一般为 7–33 层电梯房，低层易遮挡、中高非顶层采光佳、顶层易漏水',
  },
  low_rise_walkup: {
    label: '老破小 / 多层 (5–6层)',
    shortLabel: '多层/老破小',
    description: '常见 5–6 层老公房，2–3 层最抢手，1 层潮湿暗光，4–5 层爬楼累，6 层顶楼漏水+爬楼',
  },
};

export interface FloorTierSpec {
  label: string;
  shortLabel: string;
  flightNoiseMultiplier: number;
  description: string;
  normalLabel: string;
  normalScoreDelta: number;
  normalBarScore: number;
  normalDescription: string;
}

export const BUILDING_FLOOR_META: Record<BuildingType, Record<FloorTier, FloorTierSpec>> = {
  elevator_high_rise: {
    low: {
      label: '低楼层 (1–3层 · 航道遮挡减轻)',
      shortLabel: '低楼层(1–3F)',
      flightNoiseMultiplier: 0.75,
      description: '周边楼栋与绿化形成声影遮挡，航道下体感比高层低约 5–10 dB',
      normalLabel: '低楼层 / 底楼 (1–3层 · 采光偏弱 -8分)',
      normalScoreDelta: -8,
      normalBarScore: 55,
      normalDescription: '底楼/低楼层采光易受遮挡且偏潮湿',
    },
    mid: {
      label: '中楼层 (4–12层 · 航道基准)',
      shortLabel: '中楼层(4–12F)',
      flightNoiseMultiplier: 1.0,
      description: '航道噪音基准感受区间',
      normalLabel: '中楼层 (4–12层 · 黄金楼层 +4分)',
      normalScoreDelta: 4,
      normalBarScore: 92,
      normalDescription: '黄金楼层，采光通风均衡',
    },
    high: {
      label: '高楼层 (13层+ · 航道无遮挡加重)',
      shortLabel: '高楼层(13F+)',
      flightNoiseMultiplier: 1.2,
      description: '视野开阔无建筑遮挡，直面飞机高空低频轰鸣',
      normalLabel: '高楼层 (13层+ 非顶层 · 采光佳 +4分)',
      normalScoreDelta: 4,
      normalBarScore: 92,
      normalDescription: '采光视野佳，无底楼潮湿与顶楼漏水隐患',
    },
    top: {
      label: '顶层 (无遮挡+顶板传声最重)',
      shortLabel: '顶层',
      flightNoiseMultiplier: 1.3,
      description: '无遮挡叠加屋顶楼板传声，航道下体感最重',
      normalLabel: '顶层 (易漏水/夏热冬冷 -10分)',
      normalScoreDelta: -10,
      normalBarScore: 48,
      normalDescription: '顶楼易漏水渗水，且夏热冬冷隔热较差',
    },
  },
  low_rise_walkup: {
    low: {
      label: '1楼 / 底楼 (老破小 · 航道遮挡强)',
      shortLabel: '1楼(底楼)',
      flightNoiseMultiplier: 0.72,
      description: '老小区楼栋与树荫遮挡强，航道下体感明显减轻',
      normalLabel: '1楼 / 底楼 (采光差/潮湿 -10分)',
      normalScoreDelta: -10,
      normalBarScore: 50,
      normalDescription: '老破小1楼采光遮挡重、易返潮且窗外隐私差',
    },
    mid: {
      label: '2–3层 (老破小 · 航道有遮挡)',
      shortLabel: '2–3层(黄金)',
      flightNoiseMultiplier: 0.85,
      description: '周边建筑仍有一定声影遮挡，航道噪音轻于高层',
      normalLabel: '2–3层 (老破小黄金层 +5分)',
      normalScoreDelta: 5,
      normalBarScore: 95,
      normalDescription: '6层多层黄金楼层，采光达标且上下楼轻松',
    },
    high: {
      label: '4–5层 (老破小 · 接近屋檐遮挡弱)',
      shortLabel: '4–5层(步梯)',
      flightNoiseMultiplier: 0.95,
      description: '接近楼顶高度，建筑遮挡明显减弱',
      normalLabel: '4–5层 (采光好但爬楼偏累 -4分)',
      normalScoreDelta: -4,
      normalBarScore: 68,
      normalDescription: '采光通风优于低层，但6层老破小4–5层爬楼较累（加装电梯可在下方户型项加分）',
    },
    top: {
      label: '6楼 / 顶层 (老破小 · 顶板传声重)',
      shortLabel: '6楼(顶层)',
      flightNoiseMultiplier: 1.15,
      description: '平顶屋面无遮挡且老楼板隔声偏弱，航道下体感较重',
      normalLabel: '6楼 / 顶层 (易漏水+夏热+爬楼 -14分)',
      normalScoreDelta: -14,
      normalBarScore: 40,
      normalDescription: '老破小顶楼平顶极易漏水渗水、夏热冬冷，且爬6层最累',
    },
  },
};

export const FLOOR_TIER_META: Record<FloorTier, FloorTierSpec> =
  BUILDING_FLOOR_META.elevator_high_rise;

export function getFloorTierMeta(
  floorTier: FloorTier,
  buildingType: BuildingType = 'elevator_high_rise'
): FloorTierSpec {
  return BUILDING_FLOOR_META[buildingType][floorTier];
}

export interface WeightPreset {
  id: WeightPresetId;
  name: string;
  description: string;
  weights: WeightConfig;
}

export const WEIGHT_PRESETS: WeightPreset[] = [
  {
    id: 'commuter',
    name: '打工人通勤优先',
    description: '早晚高峰省时第一，兼顾生活、户型与安静度',
    weights: {
      commute: 30,
      living: 20,
      amenities: 10,
      parking: 10,
      noise: 10,
      floorplan: 20,
    },
  },
  {
    id: 'driver',
    name: '有车一族',
    description: '重点考量小区停车便利度、自驾通勤与户型质量',
    weights: {
      commute: 20,
      living: 15,
      amenities: 10,
      parking: 20,
      noise: 10,
      floorplan: 25,
    },
  },
  {
    id: 'couple',
    name: '情侣 / 品质生活',
    description: '注重双人通勤折中、生活商圈、户型品质与安静度',
    weights: {
      commute: 20,
      living: 20,
      amenities: 15,
      parking: 10,
      noise: 10,
      floorplan: 25,
    },
  },
  {
    id: 'comfort',
    name: '居住舒适优先',
    description: '把户型采光、居住安静与医疗绿地放在高优先级',
    weights: {
      commute: 15,
      living: 15,
      amenities: 15,
      parking: 10,
      noise: 15,
      floorplan: 30,
    },
  },
  {
    id: 'balanced',
    name: '六维均衡',
    description: '六大维度接近等权评估，客观考察房源综合实力',
    weights: {
      commute: 18,
      living: 18,
      amenities: 16,
      parking: 16,
      noise: 16,
      floorplan: 16,
    },
  },
];

export const DEFAULT_WEIGHTS: WeightConfig = { ...WEIGHT_PRESETS[0].weights };

export const DEFAULT_WORKPLACES: Workplace[] = [
  {
    id: 'default-wp-me',
    label: '我',
    name: '空港六路',
    address: '长宁区空港六路（虹桥机场东片区）',
    coord: { lat: 31.184443, lng: 121.34801 },
    commuteMode: 'driving',
    departureTime: '08:30',
  },
  {
    id: 'default-wp-her',
    label: '她',
    name: '红阵易审(上海)数据科技有限公司',
    address: '闵行区浦江镇联航路1505弄复地浦江中心',
    coord: { lat: 31.076569, lng: 121.518078 },
    commuteMode: 'transit',
    departureTime: '08:30',
  },
];

export const POPULAR_SHANGHAI_WORKPLACES: Omit<Workplace, 'id' | 'label' | 'commuteMode'>[] = [
  {
    name: '陆家嘴金融城',
    address: '浦东新区陆家嘴环路',
    coord: { lat: 31.2397, lng: 121.4998 },
  },
  {
    name: '张江科学城 / 张江高科',
    address: '浦东新区松涛路/祖冲之路',
    coord: { lat: 31.2038, lng: 121.5877 },
  },
  {
    name: '漕河泾开发区',
    address: '徐汇区宜山路900号',
    coord: { lat: 31.1695, lng: 121.4017 },
  },
  {
    name: '静安寺商圈',
    address: '静安区南京西路1601号',
    coord: { lat: 31.2236, lng: 121.4459 },
  },
  {
    name: '徐家汇商圈',
    address: '徐汇区漕溪北路/虹桥路',
    coord: { lat: 31.1945, lng: 121.4375 },
  },
  {
    name: '虹桥商务区',
    address: '闵行区申长路/苏虹路',
    coord: { lat: 31.1942, lng: 121.3186 },
  },
  {
    name: '人民广场',
    address: '黄浦区人民大道',
    coord: { lat: 31.2304, lng: 121.4737 },
  },
  {
    name: '前滩太古里',
    address: '浦东新区东育路500号',
    coord: { lat: 31.1525, lng: 121.4775 },
  },
  {
    name: '五角场创智天地',
    address: '杨浦区淞沪路/大学路',
    coord: { lat: 31.3005, lng: 121.5146 },
  },
];

// Shanghai elevated / ground-level metro sections (partial + full elevated lines)
// Used to distinguish high-noise elevated rail sections from quiet underground stations.
const LINE_3_UNDERGROUND_EXCEPTIONS = ['铁力路'];

const LINE_3_4_SHARED_ELEVATED = [
  '宝山路',
  '东宝兴路',
  '虹口足球场',
  '赤峰路',
  '大柏树',
  '江湾镇',
  '中潭路',
  '镇坪路',
  '曹杨路',
  '金沙江路',
  '中山公园',
  '延安西路',
  '虹桥路',
];

const LINE_1_ELEVATED = [
  '莘庄',
  '外环路',
  '莲花路',
  '锦江乐园',
  '汶水路',
  '彭浦新村',
  '共康路',
  '通河新村',
  '呼兰路',
  '共富新村',
  '宝安公路',
  '友谊西路',
  '富锦路',
];

const LINE_6_ELEVATED = [
  '五洲大道',
  '洲海路',
  '外高桥保税区南',
  '航津路',
  '外高桥保税区北',
  '港城路',
];

const LINE_8_ELEVATED = [
  '芦恒路',
  '浦江镇',
  '江月路',
  '联航路',
  '沈杜公路',
];

const LINE_9_ELEVATED = ['九亭', '泗泾', '佘山', '洞泾'];

const LINE_11_ELEVATED = [
  '嘉定西',
  '嘉定北',
  '白银路',
  '嘉定新城',
  '上海赛车场',
  '昌吉东路',
  '上海汽车城',
  '安亭',
  '兆丰路',
  '光明路',
  '花桥',
  '秀沿路',
  '康新公路',
];

const LINE_16_17_ELEVATED = [
  '罗山路',
  '周浦东',
  '鹤沙航城',
  '航头东',
  '新场',
  '野生动物园',
  '惠南东',
  '书院',
  '徐盈路',
  '徐泾北城',
  '嘉松中路',
  '赵巷',
  '汇金路',
  '淀山湖大道',
  '朱家角',
  '东方绿舟',
];

const ALL_ELEVATED_STATIONS = new Set([
  ...LINE_3_4_SHARED_ELEVATED,
  ...LINE_1_ELEVATED,
  ...LINE_6_ELEVATED,
  ...LINE_8_ELEVATED,
  ...LINE_9_ELEVATED,
  ...LINE_11_ELEVATED,
  ...LINE_16_17_ELEVATED,
]);

export type MetroNoiseClass = 'maglev' | 'elevated_metro' | 'underground';

export function classifyMetroStationNoise(
  stationName: string,
  linesText = ''
): MetroNoiseClass {
  const normalizedName = stationName.replace(/(地铁站|站|\(.*?\)|（.*?）)/g, '').trim();
  const combined = `${stationName} ${linesText}`;

  if (combined.includes('磁浮') || combined.includes('磁悬浮')) {
    return 'maglev';
  }

  // Line 5 is elevated/ground-level throughout
  if (/(^|[^0-9])5号线/.test(combined)) {
    return 'elevated_metro';
  }

  // Line 3 is elevated/ground-level throughout except 铁力路
  if (
    /(^|[^0-9])3号线/.test(combined) &&
    !LINE_3_UNDERGROUND_EXCEPTIONS.some((ex) => normalizedName.includes(ex))
  ) {
    return 'elevated_metro';
  }

  for (const station of ALL_ELEVATED_STATIONS) {
    if (normalizedName.includes(station)) {
      return 'elevated_metro';
    }
  }

  return 'underground';
}

export const MAJOR_SHANGHAI_MALL_KEYWORDS = [
  '万象城',
  '万象天地',
  '万象汇',
  '万达广场',
  '大悦城',
  '太古里',
  '太古汇',
  '国金中心',
  'ifc',
  '恒隆',
  '港汇',
  'k11',
  'tx淮海',
  '久光',
  '嘉里中心',
  '芮欧',
  '晶品',
  'iapm',
  '环贸',
  '正大广场',
  '八佰伴',
  '世纪汇',
  '环球港',
  '瑞虹天地',
  '合生汇',
  '龙之梦',
  '来福士',
  '七宝万科',
  '万科广场',
  '印象城',
  '爱琴海',
  '新天地',
  'bfc',
  '龙湖天街',
  '天街',
  '凯德',
  '仲盛',
  '维璟',
  '金桥国际',
  'lcm',
  '置汇旭辉',
  '嘉亭荟',
  '蟠龙天地',
  '大融城',
  '百联又一城',
  '百联中环',
  '百联南方',
  '百联西郊',
  '世博源',
  '陆家嘴中心',
  '长泰广场',
  '汇智国际',
  '美罗城',
  '环宇城',
  '晶耀前滩',
  '前滩公园巷',
  '百联',
  '购物中心',
  '商业中心',
  '奥特莱斯',
];

export function isMajorShanghaiMall(name: string): boolean {
  const lower = name.toLowerCase();
  return MAJOR_SHANGHAI_MALL_KEYWORDS.some((kw) => lower.includes(kw.toLowerCase()));
}

export const SHANGHAI_COFFEE_TEA_BRANDS = [
  '瑞幸',
  'luckin',
  '蜜雪冰城',
  '蜜雪',
  '库迪',
  'cotti',
  'manner',
  '星巴克',
  'starbucks',
  '霸王茶姬',
  '喜茶',
  'heytea',
  '茶百道',
  '一点点',
  '古茗',
  '沪上阿姨',
  'm stand',
  'mstand',
  '奈雪',
  '乐乐茶',
  "peet's",
  'peets',
  '皮爷',
  'tims',
  '天好',
  'costa',
  '挪瓦',
  'nowwa',
  '代数学家',
  'seesaw',
  'arabica',
  '蓝瓶',
  'blue bottle',
  '阿嬷手作',
  '茉莉奶白',
  '爷爷不泡茶',
  'coco',
  '都可',
  '书亦',
  '益禾堂',
  '7分甜',
];

export const SHANGHAI_SUPERMARKET_BRANDS = [
  '盒马',
  '奥乐齐',
  'aldi',
  '七鲜',
  '7fresh',
  '山姆',
  '开市客',
  'costco',
  '大润发',
  '永辉',
  '麦德龙',
  '华润万家',
  'ol\'e',
  'blt',
  '世纪联华',
  '联华',
  '农工商',
  'citysuper',
  "city'super",
  '家乐福',
  '沃尔玛',
  '比宜德',
  '叮咚',
  '小象',
  '清美鲜食',
  '康品汇',
  '好特卖',
];

export function matchBrandName(
  poiName: string,
  builtInBrands: string[],
  customBrands: string[] = []
): string | null {
  const normalized = poiName.trim().toLowerCase();
  if (!normalized) return null;
  for (const b of customBrands) {
    const kw = b.trim().toLowerCase();
    if (kw && normalized.includes(kw)) return b.trim();
  }
  for (const b of builtInBrands) {
    const kw = b.trim().toLowerCase();
    if (kw && normalized.includes(kw)) return b.trim();
  }
  return null;
}
