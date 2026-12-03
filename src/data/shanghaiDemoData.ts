import { formatDistanceKm } from '../engine/scoring';
import {
  calculateShanghaiMetroFare,
  estimateDemoCongestedRoads,
  estimateMorningPeakDriving,
} from '../engine/shanghaiTraffic';
import type {
  CommuteLeg,
  DrivingRouteStats,
  LatLng,
  LocationRawData,
  MorningDepartureTime,
  PoiCategory,
  PoiItem,
  RiskCandidate,
  SearchPlaceSuggestion,
  TransitRouteStats,
  Workplace,
} from '../types/rental';

interface DemoCompoundProfile {
  id: string;
  name: string;
  address: string;
  district: string;
  coord: LatLng;
  defaultRent: number;
  metros: Array<{
    name: string;
    distance: number;
    linesText: string;
    offsetLat: number;
    offsetLng: number;
  }>;
  walkFactor: number;
  counts: {
    convenience: number;
    restaurant: number;
    fresh_market: number;
    mall: number;
    cafe: number;
    gym: number;
    cinema: number;
    pharmacy: number;
    community_hospital: number;
    tier3_hospital: number;
    kindergarten: number;
    primary_school: number;
    middle_school: number;
    park: number;
    major_park: number;
    parking?: number;
  };
  nearest: {
    mall: number;
    fresh_market: number;
    community_hospital: number;
    tier3_hospital: number;
    kindergarten: number;
    primary_school: number;
    middle_school: number;
    park: number;
    major_park: number;
  };
  sampleNames: {
    mall: string[];
    fresh_market: string[];
    community_hospital: string[];
    tier3_hospital: string[];
    school: string[];
    park: string[];
    major_park: string[];
  };
  risks: Array<{
    name: string;
    type: RiskCandidate['type'];
    distance: number;
    offsetLat: number;
    offsetLng: number;
  }>;
}

const DEMO_COMPOUNDS: DemoCompoundProfile[] = [
  {
    id: 'demo-jingan',
    name: '静安豪景苑（静安寺板块）',
    address: '静安区愚园路/常德路',
    district: '静安区',
    coord: { lat: 31.2248, lng: 121.4423 },
    defaultRent: 9800,
    metros: [
      { name: '静安寺站', distance: 340, linesText: '2号线;7号线;14号线', offsetLat: -0.0012, offsetLng: 0.0028 },
      { name: '江苏路站', distance: 860, linesText: '2号线;11号线', offsetLat: -0.0022, offsetLng: -0.0075 },
    ],
    walkFactor: 1.18,
    counts: {
      convenience: 8, restaurant: 45, fresh_market: 4, mall: 5, cafe: 18, gym: 8, cinema: 3,
      pharmacy: 6, community_hospital: 2, tier3_hospital: 3, kindergarten: 4, primary_school: 3, middle_school: 2,
      park: 3, major_park: 1,
    },
    nearest: {
      mall: 320, fresh_market: 380, community_hospital: 650, tier3_hospital: 920,
      kindergarten: 310, primary_school: 480, middle_school: 620, park: 280, major_park: 1650,
    },
    sampleNames: {
      mall: ['静安嘉里中心', '久光百货', '芮欧百货'],
      fresh_market: ['ALDI奥乐齐(静安店)', '盒马鲜生', '愚园路菜场'],
      community_hospital: ['静安寺街道社区卫生服务中心', '静安区中心医院'],
      tier3_hospital: ['华山医院(总院)', '华东医院', '上海市第一妇婴保健院'],
      school: ['静安区第一中心小学', '市西中学', '南西幼儿园'],
      park: ['静安公园', '常德路口袋公园'],
      major_park: ['中山公园'],
    },
    risks: [
      { name: '延安高架路', type: 'elevated_road', distance: 270, offsetLat: -0.0024, offsetLng: 0.0005 },
    ],
  },
  {
    id: 'demo-xujiahui',
    name: '汇贤居（徐家汇板块）',
    address: '徐汇区宛平南路/肇嘉浜路',
    district: '徐汇区',
    coord: { lat: 31.1965, lng: 121.4418 },
    defaultRent: 9200,
    metros: [
      { name: '徐家汇站', distance: 460, linesText: '1号线;9号线;11号线', offsetLat: -0.0021, offsetLng: -0.0038 },
      { name: '肇嘉浜路站', distance: 680, linesText: '7号线;9号线', offsetLat: 0.0025, offsetLng: 0.0061 },
    ],
    walkFactor: 1.2,
    counts: {
      convenience: 7, restaurant: 40, fresh_market: 3, mall: 6, cafe: 15, gym: 7, cinema: 4,
      pharmacy: 5, community_hospital: 2, tier3_hospital: 4, kindergarten: 4, primary_school: 3, middle_school: 3,
      park: 3, major_park: 1,
    },
    nearest: {
      mall: 420, fresh_market: 450, community_hospital: 580, tier3_hospital: 1100,
      kindergarten: 350, primary_school: 460, middle_school: 520, park: 380, major_park: 1350,
    },
    sampleNames: {
      mall: ['港汇恒隆广场', '美罗城', '徐家汇书院/One ITC'],
      fresh_market: ['汇联商厦生鲜', '盒马鲜生(徐汇)', '天钥桥菜场'],
      community_hospital: ['徐家汇街道社区卫生服务中心'],
      tier3_hospital: ['上海市第六人民医院', '中山医院', '龙华医院'],
      school: ['汇师小学', '徐汇中学', '乌南幼儿园'],
      park: ['徐家汇公园', '光启公园'],
      major_park: ['徐家汇公园/衡复绿地'],
    },
    risks: [],
  },
  {
    id: 'demo-zhongshan',
    name: '兆丰嘉园（中山公园·紧邻高架轨交）',
    address: '长宁区长宁路/凯旋路',
    district: '长宁区',
    coord: { lat: 31.2192, lng: 121.4163 },
    defaultRent: 7600,
    metros: [
      { name: '中山公园站', distance: 135, linesText: '2号线;3号线;4号线', offsetLat: -0.0008, offsetLng: 0.0009 },
      { name: '延安西路站', distance: 820, linesText: '3号线;4号线', offsetLat: -0.0071, offsetLng: 0.0011 },
    ],
    walkFactor: 1.15,
    counts: {
      convenience: 6, restaurant: 34, fresh_market: 3, mall: 4, cafe: 10, gym: 6, cinema: 2,
      pharmacy: 4, community_hospital: 2, tier3_hospital: 2, kindergarten: 3, primary_school: 2, middle_school: 2,
      park: 2, major_park: 1,
    },
    nearest: {
      mall: 220, fresh_market: 390, community_hospital: 720, tier3_hospital: 1850,
      kindergarten: 410, primary_school: 650, middle_school: 780, park: 290, major_park: 420,
    },
    sampleNames: {
      mall: ['龙之梦城市生活中心', '长宁来福士'],
      fresh_market: ['盒马鲜生(长宁来福士)', '武夷路菜市场'],
      community_hospital: ['华阳街道社区卫生服务中心', '同仁医院'],
      tier3_hospital: ['光华中西医结合医院', '华东医院'],
      school: ['愚园路第一小学', '市三女中', '兆丰幼儿园'],
      park: ['中山公园'],
      major_park: ['中山公园', '苏州河华政滨河步道'],
    },
    risks: [
      { name: '内环高架路（中山北一路段）', type: 'elevated_road', distance: 240, offsetLat: 0.0018, offsetLng: -0.0013 },
    ],
  },
  {
    id: 'demo-lujiazui',
    name: '世茂滨江花园（陆家嘴南滨江）',
    address: '浦东新区潍坊西路1号',
    district: '浦东新区',
    coord: { lat: 31.2266, lng: 121.5096 },
    defaultRent: 11200,
    metros: [
      { name: '东昌路站', distance: 640, linesText: '2号线', offsetLat: 0.0038, offsetLng: 0.0048 },
      { name: '商城路站', distance: 780, linesText: '9号线', offsetLat: 0.0018, offsetLng: 0.0079 },
    ],
    walkFactor: 1.22,
    counts: {
      convenience: 5, restaurant: 26, fresh_market: 3, mall: 4, cafe: 12, gym: 6, cinema: 2,
      pharmacy: 4, community_hospital: 1, tier3_hospital: 2, kindergarten: 3, primary_school: 2, middle_school: 2,
      park: 3, major_park: 2,
    },
    nearest: {
      mall: 620, fresh_market: 420, community_hospital: 950, tier3_hospital: 1450,
      kindergarten: 380, primary_school: 560, middle_school: 820, park: 260, major_park: 320,
    },
    sampleNames: {
      mall: ['第一八佰伴', '正大广场', '国金中心IFC'],
      fresh_market: ['盒马鲜生(八佰伴)', '百佳永辉', '潍坊菜市场'],
      community_hospital: ['陆家嘴社区卫生服务中心'],
      tier3_hospital: ['东方医院(本部)', '仁济医院(东院)'],
      school: ['明珠小学', '建平中学西校', '冰厂田幼儿园'],
      park: ['滨江公园', '陆家嘴中心绿地'],
      major_park: ['浦东滨江绿道', '陆家嘴中心绿地'],
    },
    risks: [],
  },
  {
    id: 'demo-century',
    name: '大唐盛世花园（世纪公园板块）',
    address: '浦东新区樱花路801弄',
    district: '浦东新区',
    coord: { lat: 31.2089, lng: 121.5594 },
    defaultRent: 8400,
    metros: [
      { name: '世纪公园站', distance: 410, linesText: '2号线', offsetLat: 0.0025, offsetLng: -0.0031 },
      { name: '龙阳路站', distance: 890, linesText: '2号线;7号线;16号线;18号线;磁浮线', offsetLat: -0.0061, offsetLng: -0.0022 },
    ],
    walkFactor: 1.18,
    counts: {
      convenience: 5, restaurant: 24, fresh_market: 3, mall: 2, cafe: 7, gym: 4, cinema: 2,
      pharmacy: 4, community_hospital: 1, tier3_hospital: 1, kindergarten: 3, primary_school: 2, middle_school: 2,
      park: 3, major_park: 1,
    },
    nearest: {
      mall: 580, fresh_market: 410, community_hospital: 780, tier3_hospital: 2600,
      kindergarten: 340, primary_school: 510, middle_school: 690, park: 310, major_park: 350,
    },
    sampleNames: {
      mall: ['嘉里城', '证大喜马拉雅中心'],
      fresh_market: ['ALDI奥乐齐', '盒马鲜生', '牡丹菜场'],
      community_hospital: ['花木社区卫生服务中心'],
      tier3_hospital: ['浦东新区人民医院/仁济东院'],
      school: ['海桐小学', '建平世纪中学', '牡丹幼儿园'],
      park: ['世纪公园', '樱花路口袋绿地'],
      major_park: ['世纪公园'],
    },
    risks: [],
  },
  {
    id: 'demo-zhangjiang',
    name: '汤臣豪园（张江高科板块）',
    address: '浦东新区晨晖路825弄',
    district: '浦东新区',
    coord: { lat: 31.2016, lng: 121.5892 },
    defaultRent: 7200,
    metros: [
      { name: '张江高科站', distance: 590, linesText: '2号线', offsetLat: 0.0028, offsetLng: -0.0044 },
      { name: '金科路站', distance: 1250, linesText: '2号线', offsetLat: 0.0024, offsetLng: 0.011 },
    ],
    walkFactor: 1.24,
    counts: {
      convenience: 4, restaurant: 19, fresh_market: 2, mall: 2, cafe: 6, gym: 3, cinema: 1,
      pharmacy: 3, community_hospital: 1, tier3_hospital: 1, kindergarten: 2, primary_school: 2, middle_school: 1,
      park: 2, major_park: 1,
    },
    nearest: {
      mall: 890, fresh_market: 460, community_hospital: 980, tier3_hospital: 2200,
      kindergarten: 420, primary_school: 690, middle_school: 940, park: 480, major_park: 1350,
    },
    sampleNames: {
      mall: ['长泰广场', '汇智国际商业中心'],
      fresh_market: ['盒马鲜生(长泰店)', '张江菜市场'],
      community_hospital: ['张江镇社区卫生服务中心'],
      tier3_hospital: ['曙光医院(东院)'],
      school: ['张江高科实验小学', '张江集团中学', '藿香幼儿园'],
      park: ['张江主题公园', '广兰公园'],
      major_park: ['川杨河绿道/张江体育公园'],
    },
    risks: [],
  },
  {
    id: 'demo-qiaohejing',
    name: '古美小区（漕河泾 / 锦江乐园旁）',
    address: '闵行区古美路/东兰路',
    district: '闵行区',
    coord: { lat: 31.1588, lng: 121.4049 },
    defaultRent: 5600,
    metros: [
      { name: '东兰路站', distance: 530, linesText: '12号线', offsetLat: 0.0029, offsetLng: 0.0038 },
      { name: '虹梅路站', distance: 860, linesText: '12号线', offsetLat: 0.0027, offsetLng: -0.0079 },
    ],
    walkFactor: 1.2,
    counts: {
      convenience: 6, restaurant: 28, fresh_market: 4, mall: 2, cafe: 5, gym: 4, cinema: 1,
      pharmacy: 5, community_hospital: 2, tier3_hospital: 2, kindergarten: 4, primary_school: 3, middle_school: 2,
      park: 3, major_park: 1,
    },
    nearest: {
      mall: 760, fresh_market: 260, community_hospital: 520, tier3_hospital: 2450,
      kindergarten: 290, primary_school: 430, middle_school: 610, park: 420, major_park: 1120,
    },
    sampleNames: {
      mall: ['漕河泾印象城', '南方商城'],
      fresh_market: ['古美菜市场', '大润发/盒马奥莱'],
      community_hospital: ['古美社区卫生服务中心', '复旦大学附属儿科医院'],
      tier3_hospital: ['上海市第六人民医院', '复旦大学附属儿科医院'],
      school: ['平南小学', '古美学校', '古美中心幼儿园'],
      park: ['古美公园', '闵行体育公园周边绿地'],
      major_park: ['古美公园'],
    },
    risks: [],
  },
  {
    id: 'demo-wujiaochang',
    name: '创智坊（五角场·大学路板块）',
    address: '杨浦区伟德路/政民路',
    district: '杨浦区',
    coord: { lat: 31.3046, lng: 121.5122 },
    defaultRent: 6800,
    metros: [
      { name: '江湾体育场站', distance: 390, linesText: '10号线', offsetLat: -0.0021, offsetLng: 0.0029 },
      { name: '五角场站', distance: 760, linesText: '10号线', offsetLat: -0.0059, offsetLng: 0.0024 },
    ],
    walkFactor: 1.18,
    counts: {
      convenience: 7, restaurant: 42, fresh_market: 3, mall: 4, cafe: 14, gym: 6, cinema: 3,
      pharmacy: 4, community_hospital: 2, tier3_hospital: 2, kindergarten: 3, primary_school: 3, middle_school: 2,
      park: 2, major_park: 1,
    },
    nearest: {
      mall: 450, fresh_market: 420, community_hospital: 790, tier3_hospital: 1450,
      kindergarten: 360, primary_school: 490, middle_school: 680, park: 440, major_park: 1280,
    },
    sampleNames: {
      mall: ['合生汇', '万达广场', '百联又一城'],
      fresh_market: ['盒马鲜生(合生汇)', '政通路菜场'],
      community_hospital: ['五角场社区卫生服务中心'],
      tier3_hospital: ['长海医院', '肺科医院'],
      school: ['二师附小', '同济一附中', '五角场幼儿园'],
      park: ['江湾体育场绿地', '新江湾城公园'],
      major_park: ['新江湾城生态公园'],
    },
    risks: [],
  },
  {
    id: 'demo-qianshan',
    name: '晶耀名邸（前滩国际商务区）',
    address: '浦东新区芋秋路/东育路',
    district: '浦东新区',
    coord: { lat: 31.1539, lng: 121.4791 },
    defaultRent: 9500,
    metros: [
      { name: '东方体育中心站', distance: 360, linesText: '6号线;8号线;11号线', offsetLat: 0.0024, offsetLng: -0.0019 },
    ],
    walkFactor: 1.15,
    counts: {
      convenience: 5, restaurant: 26, fresh_market: 2, mall: 3, cafe: 9, gym: 5, cinema: 2,
      pharmacy: 3, community_hospital: 1, tier3_hospital: 1, kindergarten: 3, primary_school: 2, middle_school: 1,
      park: 3, major_park: 2,
    },
    nearest: {
      mall: 260, fresh_market: 320, community_hospital: 980, tier3_hospital: 2100,
      kindergarten: 390, primary_school: 520, middle_school: 740, park: 290, major_park: 450,
    },
    sampleNames: {
      mall: ['前滩太古里', '晶耀前滩', '前滩公园巷'],
      fresh_market: ['CitySuper/盒马鲜生(晶耀)'],
      community_hospital: ['三林社区卫生服务中心'],
      tier3_hospital: ['东方医院(南院)'],
      school: ['华二前滩学校', '惠灵顿外籍子女学校'],
      park: ['前滩休闲公园', '前滩友城公园'],
      major_park: ['前滩滨江休闲公园', '前滩体育公园'],
    },
    risks: [
      { name: '中环高架路（华夏西路段）', type: 'elevated_road', distance: 280, offsetLat: 0.0023, offsetLng: 0.001 },
    ],
  },
  {
    id: 'demo-daning',
    name: '大宁金茂府（大宁国际板块）',
    address: '静安区广中西路/彭江路',
    district: '静安区',
    coord: { lat: 31.2838, lng: 121.4488 },
    defaultRent: 8800,
    metros: [
      { name: '上海马戏城站', distance: 680, linesText: '1号线', offsetLat: -0.0044, offsetLng: 0.0042 },
      { name: '汶水路站', distance: 920, linesText: '1号线', offsetLat: 0.0061, offsetLng: 0.0055 },
    ],
    walkFactor: 1.2,
    counts: {
      convenience: 5, restaurant: 24, fresh_market: 3, mall: 3, cafe: 6, gym: 4, cinema: 2,
      pharmacy: 4, community_hospital: 2, tier3_hospital: 2, kindergarten: 3, primary_school: 2, middle_school: 2,
      park: 2, major_park: 1,
    },
    nearest: {
      mall: 540, fresh_market: 420, community_hospital: 710, tier3_hospital: 1380,
      kindergarten: 350, primary_school: 490, middle_school: 650, park: 380, major_park: 420,
    },
    sampleNames: {
      mall: ['大宁久光中心', '大宁国际商业广场', '大宁音乐广场'],
      fresh_market: ['盒马鲜生(大宁)', '大宁菜市场'],
      community_hospital: ['大宁路街道社区卫生服务中心'],
      tier3_hospital: ['上海市第十人民医院', '同济大学附属口腔/第十医院'],
      school: ['大宁国际小学', '风华初级中学'],
      park: ['大宁公园'],
      major_park: ['大宁郁金香公园'],
    },
    risks: [],
  },
  {
    id: 'demo-gubei',
    name: '古北壹号（古北国际社区）',
    address: '闵行区红松东路1088弄',
    district: '闵行区',
    coord: { lat: 31.1923, lng: 121.3915 },
    defaultRent: 10500,
    metros: [
      { name: '伊犁路站', distance: 780, linesText: '10号线', offsetLat: 0.0059, offsetLng: 0.0038 },
      { name: '红宝石路站', distance: 840, linesText: '15号线', offsetLat: -0.0012, offsetLng: 0.0085 },
    ],
    walkFactor: 1.22,
    counts: {
      convenience: 5, restaurant: 28, fresh_market: 3, mall: 3, cafe: 10, gym: 5, cinema: 2,
      pharmacy: 3, community_hospital: 1, tier3_hospital: 1, kindergarten: 3, primary_school: 2, middle_school: 2,
      park: 2, major_park: 1,
    },
    nearest: {
      mall: 650, fresh_market: 380, community_hospital: 890, tier3_hospital: 2650,
      kindergarten: 310, primary_school: 520, middle_school: 690, park: 420, major_park: 1180,
    },
    sampleNames: {
      mall: ['高岛屋百货', '古北1699商业广场', '尚嘉中心'],
      fresh_market: ['APITA雅品嘉', '黄金城道生鲜超市'],
      community_hospital: ['虹桥社区卫生服务中心'],
      tier3_hospital: ['上海市第六人民医院', '同仁医院'],
      school: ['建青实验学校', '协和双语学校'],
      park: ['黄金城道步行街绿地', '新虹桥中心花园'],
      major_park: ['新虹桥中心花园'],
    },
    risks: [],
  },
  {
    id: 'demo-hongqiao',
    name: '万科时一区（虹桥商务区）',
    address: '闵行区申滨路/宁虹路',
    district: '闵行区',
    coord: { lat: 31.2017, lng: 121.3125 },
    defaultRent: 6400,
    metros: [
      { name: '虹桥火车站', distance: 980, linesText: '2号线;10号线;17号线', offsetLat: -0.0076, offsetLng: 0.0061 },
    ],
    walkFactor: 1.25,
    counts: {
      convenience: 4, restaurant: 22, fresh_market: 2, mall: 3, cafe: 7, gym: 3, cinema: 2,
      pharmacy: 3, community_hospital: 1, tier3_hospital: 1, kindergarten: 2, primary_school: 1, middle_school: 1,
      park: 2, major_park: 1,
    },
    nearest: {
      mall: 520, fresh_market: 490, community_hospital: 1200, tier3_hospital: 2950,
      kindergarten: 460, primary_school: 820, middle_school: 1100, park: 480, major_park: 1300,
    },
    sampleNames: {
      mall: ['虹桥天地', '龙湖虹桥天街', '丽宝乐园'],
      fresh_market: ['永辉超市', '华润万家'],
      community_hospital: ['新虹社区卫生服务中心'],
      tier3_hospital: ['新虹桥国际医学中心(华山医院西院)'],
      school: ['文来实验学校', '新虹中心幼儿园'],
      park: ['虹桥商务区中央绿地'],
      major_park: ['外环西段生态绿道'],
    },
    risks: [
      { name: '京沪高铁/虹桥枢纽铁路线', type: 'railway', distance: 270, offsetLat: 0.0008, offsetLng: 0.0026 },
    ],
  },
  {
    id: 'demo-xinzhuang',
    name: '名都新城（莘庄枢纽·紧邻高架轨交）',
    address: '闵行区水清路/黎安路',
    district: '闵行区',
    coord: { lat: 31.1141, lng: 121.3847 },
    defaultRent: 4800,
    metros: [
      { name: '莘庄站', distance: 260, linesText: '1号线;5号线', offsetLat: -0.0021, offsetLng: 0.0012 },
    ],
    walkFactor: 1.2,
    counts: {
      convenience: 5, restaurant: 26, fresh_market: 3, mall: 3, cafe: 5, gym: 4, cinema: 2,
      pharmacy: 4, community_hospital: 2, tier3_hospital: 1, kindergarten: 3, primary_school: 2, middle_school: 2,
      park: 2, major_park: 1,
    },
    nearest: {
      mall: 360, fresh_market: 310, community_hospital: 620, tier3_hospital: 1650,
      kindergarten: 350, primary_school: 480, middle_school: 610, park: 490, major_park: 950,
    },
    sampleNames: {
      mall: ['仲盛世界商城', '凯德龙之梦(闵行)'],
      fresh_market: ['盒马鲜生(仲盛)', '莘庄菜市场'],
      community_hospital: ['莘庄社区卫生服务中心'],
      tier3_hospital: ['闵行区中心医院(三级乙等)'],
      school: ['莘庄镇小学', '莘松中学'],
      park: ['莘城中央公园', '莘庄公园'],
      major_park: ['莘庄梅园 / 莘城中央公园'],
    },
    risks: [
      { name: '沪闵高架路（莘庄立交）', type: 'elevated_road', distance: 230, offsetLat: -0.0018, offsetLng: -0.001 },
    ],
  },
  {
    id: 'demo-jinqiao',
    name: '碧云国际社区（金桥板块）',
    address: '浦东新区碧云路/红枫路',
    district: '浦东新区',
    coord: { lat: 31.2391, lng: 121.5945 },
    defaultRent: 7600,
    metros: [
      { name: '蓝天路站', distance: 790, linesText: '9号线;14号线', offsetLat: -0.0058, offsetLng: -0.0044 },
      { name: '云山路站', distance: 940, linesText: '6号线;14号线', offsetLat: 0.0061, offsetLng: -0.0056 },
    ],
    walkFactor: 1.2,
    counts: {
      convenience: 4, restaurant: 20, fresh_market: 3, mall: 2, cafe: 8, gym: 4, cinema: 1,
      pharmacy: 3, community_hospital: 1, tier3_hospital: 1, kindergarten: 3, primary_school: 2, middle_school: 2,
      park: 3, major_park: 1,
    },
    nearest: {
      mall: 480, fresh_market: 420, community_hospital: 850, tier3_hospital: 2650,
      kindergarten: 290, primary_school: 470, middle_school: 640, park: 250, major_park: 1100,
    },
    sampleNames: {
      mall: ['金桥国际商业广场', '啦啦宝都LaLaport', '碧云体育休闲中心'],
      fresh_market: ['奥乐齐ALDI', '城市超市', '盒马鲜生(金桥)'],
      community_hospital: ['金杨社区卫生服务中心'],
      tier3_hospital: ['公利医院'],
      school: ['平和双语学校', '德威英国国际学校', '金桥中心小学'],
      park: ['碧云中心绿地', '金桥公园'],
      major_park: ['金桥公园'],
    },
    risks: [],
  },
  {
    id: 'demo-tangzhen',
    name: '大名城紫金九号（唐镇新市镇）',
    address: '浦东新区齐爱路/高科东路',
    district: '浦东新区',
    coord: { lat: 31.2134, lng: 121.6641 },
    defaultRent: 5200,
    metros: [
      { name: '唐镇站', distance: 660, linesText: '2号线', offsetLat: 0.0048, offsetLng: -0.0031 },
    ],
    walkFactor: 1.22,
    counts: {
      convenience: 4, restaurant: 16, fresh_market: 2, mall: 2, cafe: 4, gym: 3, cinema: 1,
      pharmacy: 3, community_hospital: 1, tier3_hospital: 0, kindergarten: 2, primary_school: 2, middle_school: 1,
      park: 2, major_park: 0,
    },
    nearest: {
      mall: 690, fresh_market: 450, community_hospital: 1120, tier3_hospital: 4200,
      kindergarten: 380, primary_school: 560, middle_school: 820, park: 460, major_park: 2400,
    },
    sampleNames: {
      mall: ['恒生万鹂广场', '阳光天地'],
      fresh_market: ['盒马鲜生(阳光天地)', '唐镇菜场'],
      community_hospital: ['唐镇社区卫生服务中心'],
      tier3_hospital: [],
      school: ['东方幼儿园', '福山唐城外国语小学'],
      park: ['唐镇文化公园'],
      major_park: [],
    },
    risks: [],
  },
  {
    id: 'demo-hongkou',
    name: '虹口嘉苑（虹口足球场·高架轨交旁）',
    address: '虹口区东江湾路/花园路',
    district: '虹口区',
    coord: { lat: 31.2719, lng: 121.4806 },
    defaultRent: 6700,
    metros: [
      { name: '虹口足球场站', distance: 120, linesText: '3号线;8号线', offsetLat: -0.0006, offsetLng: 0.0009 },
      { name: '东宝兴路站', distance: 810, linesText: '3号线', offsetLat: -0.0068, offsetLng: 0.0012 },
    ],
    walkFactor: 1.15,
    counts: {
      convenience: 6, restaurant: 30, fresh_market: 4, mall: 2, cafe: 7, gym: 4, cinema: 2,
      pharmacy: 5, community_hospital: 2, tier3_hospital: 2, kindergarten: 3, primary_school: 3, middle_school: 2,
      park: 2, major_park: 1,
    },
    nearest: {
      mall: 180, fresh_market: 320, community_hospital: 580, tier3_hospital: 1150,
      kindergarten: 320, primary_school: 450, middle_school: 590, park: 240, major_park: 260,
    },
    sampleNames: {
      mall: ['凯德虹口商业中心', '曲阳百联'],
      fresh_market: ['盒马鲜生(凯德虹口)', '甜爱菜市场'],
      community_hospital: ['欧阳路社区卫生服务中心', '曲阳社区卫生服务中心'],
      tier3_hospital: ['岳阳中西医结合医院', '上海市第一人民医院(北院)'],
      school: ['崇明路小学/虹口四中心', '鲁迅中学'],
      park: ['鲁迅公园'],
      major_park: ['鲁迅公园'],
    },
    risks: [
      { name: '东江湾路变电站', type: 'substation', distance: 185, offsetLat: 0.0014, offsetLng: -0.0009 },
    ],
  },
  {
    id: 'demo-jiangqiao',
    name: '北虹桥·金鹤新城（江桥航道板块）',
    address: '嘉定区鹤友路/金沙江西路',
    district: '嘉定区',
    coord: { lat: 31.2448, lng: 121.3342 },
    defaultRent: 4600,
    metros: [
      { name: '金运路站', distance: 780, linesText: '13号线', offsetLat: -0.0038, offsetLng: -0.0061 },
    ],
    walkFactor: 1.2,
    counts: {
      convenience: 5, restaurant: 22, fresh_market: 3, mall: 2, cafe: 5, gym: 3, cinema: 2,
      pharmacy: 4, community_hospital: 1, tier3_hospital: 1, kindergarten: 3, primary_school: 2, middle_school: 1,
      park: 2, major_park: 0,
    },
    nearest: {
      mall: 740, fresh_market: 360, community_hospital: 920, tier3_hospital: 2600,
      kindergarten: 350, primary_school: 580, middle_school: 880, park: 520, major_park: 2400,
    },
    sampleNames: {
      mall: ['江桥万达广场', '北虹桥新地中心'],
      fresh_market: ['盒马奥莱/江桥菜市场'],
      community_hospital: ['江桥镇社区卫生服务中心'],
      tier3_hospital: ['上海市第一人民医院(嘉定分院)'],
      school: ['江桥小学', '曹杨二中附属江桥实验中学'],
      park: ['江桥文化公园'],
      major_park: [],
    },
    risks: [],
  },
  {
    id: 'demo-qibao',
    name: '万科城市花园（七宝航道板块）',
    address: '闵行区七莘路3333弄',
    district: '闵行区',
    coord: { lat: 31.1535, lng: 121.3458 },
    defaultRent: 6200,
    metros: [
      { name: '七宝站', distance: 590, linesText: '9号线', offsetLat: 0.0029, offsetLng: 0.0046 },
    ],
    walkFactor: 1.2,
    counts: {
      convenience: 6, restaurant: 28, fresh_market: 3, mall: 3, cafe: 6, gym: 4, cinema: 2,
      pharmacy: 4, community_hospital: 1, tier3_hospital: 1, kindergarten: 3, primary_school: 2, middle_school: 2,
      park: 2, major_park: 1,
    },
    nearest: {
      mall: 550, fresh_market: 380, community_hospital: 840, tier3_hospital: 2900,
      kindergarten: 280, primary_school: 420, middle_school: 610, park: 480, major_park: 1100,
    },
    sampleNames: {
      mall: ['七宝领展广场(原万科广场)', '宝龙城', '汇宝购物广场'],
      fresh_market: ['盒马鲜生(七宝)', '七宝农贸市场'],
      community_hospital: ['七宝社区卫生服务中心'],
      tier3_hospital: ['复旦大学附属华山医院(虹桥院区)'],
      school: ['七宝实验小学', '七宝第二中学'],
      park: ['闵行文化公园'],
      major_park: ['闵行体育公园 / 闵行文化公园'],
    },
    risks: [],
  },
];

function haversineMeters(a: LatLng, b: LatLng): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function makePoisFromCounts(
  center: LatLng,
  category: PoiCategory,
  count: number,
  nearestDist: number,
  names: string[],
  prefix: string,
  maxRadius: number
): PoiItem[] {
  const items: PoiItem[] = [];
  for (let i = 0; i < count; i++) {
    const distance =
      i === 0
        ? nearestDist
        : Math.min(maxRadius, Math.round(nearestDist + (i / Math.max(1, count)) * (maxRadius - nearestDist)));
    const angle = (i * 2.39996 + category.length) % (Math.PI * 2);
    const dLat = (Math.cos(angle) * distance) / 111000;
    const dLng = (Math.sin(angle) * distance) / (111000 * Math.cos((center.lat * Math.PI) / 180));
    items.push({
      id: `demo-${category}-${i}`,
      name: names[i] ?? `${prefix} #${i + 1}`,
      category,
      distance,
      coord: {
        lat: Number((center.lat + dLat).toFixed(6)),
        lng: Number((center.lng + dLng).toFixed(6)),
      },
    });
  }
  return items;
}

function estimateShanghaiCommuteLeg(
  from: LatLng,
  workplace: Workplace,
  walkMeters: number,
  departureTime: MorningDepartureTime = '08:30'
): CommuteLeg {
  const straightMeters = haversineMeters(from, workplace.coord);
  const straightKm = straightMeters / 1000;
  // Approximate Shanghai door-to-door transit model
  const transitDistanceMeters = Math.max(800, Math.round(straightMeters * 1.28));
  const metroRideMins = straightKm * 2.15;
  const transfers = straightKm < 4 ? 0 : straightKm < 12 ? 1 : 2;
  const walkMins = Math.round((walkMeters + 350) / 75);
  const transitDurationMinutes = Math.max(
    12,
    Math.round(walkMins + 4 + metroRideMins + transfers * 5)
  );
  const totalWalkM = walkMeters + 350;
  const transit: TransitRouteStats = {
    distanceMeters: transitDistanceMeters,
    durationMinutes: transitDurationMinutes,
    walkingMeters: totalWalkM,
    transfers,
    fareYuan: calculateShanghaiMetroFare(transitDistanceMeters),
    bikeMinutes: totalWalkM >= 600 ? Math.max(2, Math.round(totalWalkM / 220)) : undefined,
    departureTime,
  };

  // Approximate Shanghai urban free-flow driving + directional morning-peak segment model
  const drivingDistanceMeters = Math.max(1000, Math.round(straightMeters * 1.32));
  const freeFlowSpeedKmh = straightKm > 12 ? 42 : 30;
  const freeFlowBase = Math.max(5, Math.round((drivingDistanceMeters / 1000 / freeFlowSpeedKmh) * 60 + 3));
  const congestedRoads = estimateDemoCongestedRoads(from, workplace.coord);
  const peakEst = estimateMorningPeakDriving(drivingDistanceMeters, freeFlowBase, congestedRoads, {
    from,
    to: workplace.coord,
    departureTime,
    peakSource: 'demo_segment',
  });

  const driving: DrivingRouteStats = {
    distanceMeters: drivingDistanceMeters,
    durationMinutes: peakEst.freeFlowMinutes,
    freeFlowMinutes: peakEst.freeFlowMinutes,
    morningPeakMinutes: peakEst.morningPeakMinutes,
    peakMultiplier: peakEst.peakMultiplier,
    congestedRoads: peakEst.congestedRoads,
    congestedSharePct: peakEst.congestedSharePct,
    directionType: peakEst.directionType,
    peakSource: peakEst.peakSource,
    departureTime,
    tollsYuan: 0,
  };

  const mode = workplace.commuteMode ?? 'transit';
  const summary =
    mode === 'driving'
      ? `自驾 ${formatDistanceKm(driving.distanceMeters)} · ${departureTime}早高峰约 ${driving.morningPeakMinutes} 分钟(畅通${driving.freeFlowMinutes}分·演示分段)（公交 ${formatDistanceKm(transit.distanceMeters)}/${transit.durationMinutes}分）`
      : `公交 ${formatDistanceKm(transit.distanceMeters)} · 约 ${transit.durationMinutes} 分钟(${departureTime}班次) · 换乘 ${transit.transfers} 次 · 票价 ¥${transit.fareYuan}（自驾 ${formatDistanceKm(driving.distanceMeters)}/早高峰${driving.morningPeakMinutes}分）`;

  return {
    workplaceId: workplace.id,
    workplaceLabel: workplace.label,
    workplaceName: workplace.name,
    mode,
    distanceMeters: mode === 'driving' ? driving.distanceMeters : transit.distanceMeters,
    durationMinutes:
      mode === 'driving'
        ? (driving.morningPeakMinutes ?? driving.durationMinutes)
        : transit.durationMinutes,
    walkingMeters: mode === 'driving' ? 0 : transit.walkingMeters,
    transfers: mode === 'driving' ? 0 : transit.transfers,
    transit,
    driving,
    summary,
  };
}

function buildRawFromProfile(
  profile: DemoCompoundProfile,
  coord: LatLng,
  extraOffsetMeters: number,
  workplaces: Workplace[],
  departureTime: MorningDepartureTime = '08:30'
): LocationRawData {
  const nearestDist = Math.round(profile.metros[0].distance + extraOffsetMeters * 0.45);
  const walkMeters = Math.round(nearestDist * profile.walkFactor);
  const walkMinutes = Math.max(1, Math.round(walkMeters / 75));

  const metroPois: PoiItem[] = profile.metros.map((m, idx) => ({
    id: `${profile.id}-metro-${idx}`,
    name: m.name,
    category: 'metro',
    distance: Math.round(m.distance + extraOffsetMeters * (idx === 0 ? 0.45 : 0.6)),
    linesText: m.linesText,
    coord: {
      lat: profile.coord.lat + m.offsetLat,
      lng: profile.coord.lng + m.offsetLng,
    },
  }));

  const pois: Record<PoiCategory, PoiItem[]> = {
    metro: metroPois,
    convenience: makePoisFromCounts(coord, 'convenience', profile.counts.convenience, 110, ['全家便利店', '罗森便利店', '7-ELEVEn'], '便利店', 480),
    restaurant: makePoisFromCounts(coord, 'restaurant', profile.counts.restaurant, 90, ['本帮小馆', '面馆', '简餐店'], '周边餐饮', 490),
    fresh_market: makePoisFromCounts(coord, 'fresh_market', profile.counts.fresh_market, profile.nearest.fresh_market, profile.sampleNames.fresh_market, '生鲜商超', 950),
    mall: makePoisFromCounts(coord, 'mall', profile.counts.mall, profile.nearest.mall, profile.sampleNames.mall, '购物中心', Math.min(3400, Math.max(1450, profile.nearest.mall + 800))),
    cafe: makePoisFromCounts(coord, 'cafe', profile.counts.cafe, 160, ['瑞幸咖啡', 'Manner Coffee', '蜜雪冰城', '霸王茶姬', '星巴克', '库迪咖啡'], '咖啡奶茶', 850),
    gym: makePoisFromCounts(coord, 'gym', profile.counts.gym, 260, ['乐刻健身', '超级猩猩', '威尔仕健身'], '健身场馆', 1400),
    cinema: makePoisFromCounts(coord, 'cinema', profile.counts.cinema, profile.nearest.mall + 60, ['万达影城', '百丽宫影城'], '电影院', 1450),
    pharmacy: makePoisFromCounts(coord, 'pharmacy', profile.counts.pharmacy, 170, ['益丰大药房', '国大药房', '老百姓大药房'], '药店', 480),
    community_hospital: makePoisFromCounts(coord, 'community_hospital', profile.counts.community_hospital, profile.nearest.community_hospital, profile.sampleNames.community_hospital, '社区医院', 1450),
    tier3_hospital: makePoisFromCounts(coord, 'tier3_hospital', profile.counts.tier3_hospital, profile.nearest.tier3_hospital, profile.sampleNames.tier3_hospital, '三甲医院', 2950),
    park: makePoisFromCounts(coord, 'park', profile.counts.park, profile.nearest.park, profile.sampleNames.park, '社区公园', 950),
    major_park: makePoisFromCounts(coord, 'major_park', profile.counts.major_park, profile.nearest.major_park, profile.sampleNames.major_park, '大型公园绿地', 1950),
    parking: makePoisFromCounts(
      coord,
      'parking',
      profile.counts.parking ?? Math.max(2, Math.min(5, profile.counts.mall + 1)),
      profile.defaultRent >= 8000 ? 75 : 130,
      profile.defaultRent >= 8000
        ? [`${profile.name.split('（')[0]}地下车库`, '商业综合体地下停车场', '路侧公共泊位']
        : [`${profile.name.split('（')[0]}地面停车场`, '周边公共停车场'],
      '停车场',
      290
    ),
    ev_charging: makePoisFromCounts(
      coord,
      'ev_charging',
      Math.max(1, Math.min(4, Math.round((profile.counts.parking ?? 2) * 0.8 + profile.counts.mall * 0.5))),
      profile.defaultRent >= 7500 ? 220 : 420,
      ['特来电超级充电站', '星星充电(商业地下站)', '国家电网公共充电站', '蔚来超充站'],
      '公共充电站',
      950
    ),
  };

  const rawRiskCandidates: RiskCandidate[] =
    extraOffsetMeters > 600
      ? []
      : profile.risks.map((r, i) => ({
          id: `${profile.id}-risk-${i}`,
          name: r.name,
          type: r.type,
          distance: r.distance,
          coord: {
            lat: profile.coord.lat + r.offsetLat,
            lng: profile.coord.lng + r.offsetLng,
          },
        }));

  const commuteLegs = workplaces.slice(0, 2).map((wp) =>
    estimateShanghaiCommuteLeg(coord, wp, walkMeters, wp.departureTime ?? departureTime)
  );

  return {
    id: extraOffsetMeters > 80 ? `demo-custom-${coord.lat.toFixed(4)}-${coord.lng.toFixed(4)}` : profile.id,
    name: extraOffsetMeters > 80 ? `${profile.district}自选点位（近${profile.metros[0].name}）` : profile.name,
    address: extraOffsetMeters > 80 ? `距${profile.name}约 ${Math.round(extraOffsetMeters)}m` : profile.address,
    district: profile.district,
    coord,
    sourceMode: 'demo',
    fetchedAt: new Date().toISOString(),
    nearestMetroWalkMeters: walkMeters,
    nearestMetroWalkMinutes: walkMinutes,
    commuteLegs,
    pois,
    rawRiskCandidates,
  };
}

export function getDemoSeedCompounds(): Array<{
  id: string;
  name: string;
  district: string;
  coord: LatLng;
  defaultRent: number;
}> {
  return DEMO_COMPOUNDS.map((c) => ({
    id: c.id,
    name: c.name,
    district: c.district,
    coord: c.coord,
    defaultRent: c.defaultRent,
  }));
}

export function searchDemoPlaces(keyword: string): SearchPlaceSuggestion[] {
  const q = keyword.trim().toLowerCase();
  const list = q
    ? DEMO_COMPOUNDS.filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.address.toLowerCase().includes(q) ||
          c.district.toLowerCase().includes(q) ||
          c.metros.some((m) => m.name.toLowerCase().includes(q))
      )
    : DEMO_COMPOUNDS;

  return list.map((c) => ({
    id: c.id,
    name: c.name,
    address: c.address,
    district: c.district,
    coord: c.coord,
    sourceMode: 'demo',
  }));
}

export function evaluateDemoLocation(
  coord: LatLng,
  workplaces: Workplace[],
  explicitName?: string,
  explicitAddress?: string,
  departureTime: MorningDepartureTime = '08:30'
): LocationRawData {
  let nearestProfile = DEMO_COMPOUNDS[0];
  let minDist = Number.POSITIVE_INFINITY;
  for (const profile of DEMO_COMPOUNDS) {
    const d = haversineMeters(coord, profile.coord);
    if (d < minDist) {
      minDist = d;
      nearestProfile = profile;
    }
  }
  const raw = buildRawFromProfile(
    nearestProfile,
    coord,
    minDist <= 80 ? 0 : Math.min(1800, minDist),
    workplaces,
    departureTime
  );
  if (explicitName) {
    raw.name = explicitName;
  }
  if (explicitAddress) {
    raw.address = explicitAddress;
  }
  return raw;
}
