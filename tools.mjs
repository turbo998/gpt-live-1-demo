import { createHash } from 'node:crypto';

const DEFAULT_TIME_ZONE = 'UTC';
const DEFAULT_FORECAST_DAYS = 3;
const WEATHER_TIMEOUT_MS = 12_000;
const RETAIL_BRIDGE_TIMEOUT_MS = 10_000;
const MAX_LOCATION_LENGTH = 160;
const MAX_EXPRESSION_LENGTH = 256;
const RETAIL_STORE_ID = 'demo-store-014';
const RETAIL_SCENARIO_REVISION = 'demo-store-014-rev-2026-09-20-01';
const EVIDENCE_FRESHNESS_TTL_SECONDS = 900;
const APPROVAL_BOUNDARY_NOTE = 'Advice never replaces your approval';

const GEOCODING_ENDPOINT = 'https://geocoding-api.open-meteo.com/v1/search';
const FORECAST_ENDPOINT = 'https://api.open-meteo.com/v1/forecast';

const WMO_DESCRIPTIONS = new Map([
  [0, '晴'],
  [1, '大部晴朗'],
  [2, '局部多云'],
  [3, '阴'],
  [45, '雾'],
  [48, '冻雾'],
  [51, '小毛毛雨'],
  [53, '毛毛雨'],
  [55, '大毛毛雨'],
  [56, '冻毛毛雨'],
  [57, '强冻毛毛雨'],
  [61, '小雨'],
  [63, '中雨'],
  [65, '大雨'],
  [66, '冻雨'],
  [67, '强冻雨'],
  [71, '小雪'],
  [73, '中雪'],
  [75, '大雪'],
  [77, '雪粒'],
  [80, '小阵雨'],
  [81, '阵雨'],
  [82, '强阵雨'],
  [85, '小阵雪'],
  [86, '强阵雪'],
  [95, '雷暴'],
  [96, '雷暴伴小冰雹'],
  [99, '雷暴伴大冰雹'],
]);

const TOOL_NAMES = new Set([
  'get_current_time',
  'get_weather',
  'calculate',
  'lookup_beverage_menu',
  'preview_service_order',
  'inspect_store_shelf',
  'query_external_retail_signals',
  'query_cross_org_inventory',
  'draft_replenishment_proposal',
]);

const RETAIL_STORE_CATALOG = Object.freeze([
  {
    sku_id: 'SKU-OAT-1L',
    sku_name: 'Oat Drink 1L',
    aliases: ['oat drink 1l', 'oat drink', 'oat', 'sku-oat-1l', 'a3', '燕麦奶', '燕麦饮'],
    shelf_id: 'A3',
    aisle: 'Aisle 3 - Plant Beverages',
    default_scenario: 'normal',
    on_shelf_units: 6,
    par_level_units: 24,
    backroom_units: 18,
    esl_status: 'online',
    esl_price_cny: 18.5,
    units_per_case: 12,
    eventhouse_oos_signals: [
      { store_id: RETAIL_STORE_ID, shelf_id: 'A3', signal: 'low_stock_watch', on_shelf_units: 6, par_level_units: 24 },
    ],
    dc_available_cases: 48,
    nearby_stores: [
      { store_id: 'demo-store-019', distance_km: 2.3, on_hand_cases: 11 },
      { store_id: 'demo-store-027', distance_km: 4.1, on_hand_cases: 7 },
    ],
    authorized_atp_cases: 140,
    alternate_depot_eta_hours: 14,
    supplier_unit_cost_cny: 88.0,
    rival_retailer_allocations: [
      { account_code: 'PARTNER-B', reserved_cases: 60 },
      { account_code: 'PARTNER-C', reserved_cases: 45 },
    ],
  },
  {
    sku_id: 'SKU-SPK-500',
    sku_name: 'Sparkling Water 500ml',
    aliases: ['sparkling water 500ml', 'sparkling water', 'sparkling', 'sku-spk-500', 'a2', '气泡水', '苏打水'],
    shelf_id: 'A2',
    aisle: 'Aisle 2 - Cold Drinks',
    default_scenario: 'no_stock',
    on_shelf_units: 0,
    par_level_units: 36,
    backroom_units: 0,
    esl_status: 'oos_alert',
    esl_price_cny: 6.0,
    units_per_case: 24,
    eventhouse_oos_signals: [
      { store_id: RETAIL_STORE_ID, shelf_id: 'A2', signal: 'critical_oos', on_shelf_units: 0, par_level_units: 36 },
    ],
    dc_available_cases: 12,
    nearby_stores: [
      { store_id: 'demo-store-019', distance_km: 2.3, on_hand_cases: 4 },
      { store_id: 'demo-store-027', distance_km: 4.1, on_hand_cases: 2 },
    ],
    authorized_atp_cases: 95,
    alternate_depot_eta_hours: 8,
    supplier_unit_cost_cny: 42.5,
    rival_retailer_allocations: [
      { account_code: 'PARTNER-B', reserved_cases: 80 },
      { account_code: 'PARTNER-C', reserved_cases: 35 },
    ],
  },
]);

const BEVERAGE_CATALOG = Object.freeze([
  {
    name: '星尘厚乳拿铁',
    aliases: ['星辰厚乳拿铁', '星尘拿铁', '星辰拿铁'],
    category: 'coffee',
    price_cny: 25,
    calories_kcal: 245,
    caffeine: 'medium',
    options: ['标准冰', '少冰', '去冰', '热', '换燕麦奶(+¥3)', '半糖'],
    highlight: '冷萃厚乳基底配肯尼亚深烘浓缩，可换燕麦奶（乳糖友好）',
  },
  {
    name: '岩韵大红袍',
    aliases: ['盐运大红袍', '言韵大红袍', '大红袍牛乳茶'],
    category: 'tea',
    price_cny: 22,
    calories_kcal: 160,
    caffeine: 'medium-high',
    options: ['标准冰', '少冰', '去冰', '热', '三分糖', '无糖'],
    highlight: '武夷山岩骨花香乌龙原叶现泡，回甘醇厚',
  },
  {
    name: '青提青柑冰',
    aliases: ['青提青干冰', '青提柑冰', '青柑冰茶'],
    category: 'fruit_tea',
    price_cny: 19,
    calories_kcal: 135,
    caffeine: 'low',
    options: ['标准冰', '少冰', '五分糖', '三分糖'],
    highlight: '阳光玫瑰青提手捣配新会小青柑，清爽解腻',
  },
  {
    name: '减脂小奶茉',
    aliases: ['减脂小奶沫', '小奶茉', '小奶沫'],
    category: 'milk_tea',
    price_cny: 18,
    calories_kcal: 128,
    caffeine: 'low-medium',
    options: ['标准冰', '少冰', '去冰', '热', '零卡糖', '换脱脂奶'],
    highlight: '七窨茉莉绿茶配脱脂轻乳，低卡轻负担',
  },
  {
    name: '轻芝红茶椰青',
    aliases: ['青汁红茶椰青', '轻芝椰青', '红茶椰青'],
    category: 'fruit_tea',
    price_cny: 23,
    calories_kcal: 175,
    caffeine: 'medium',
    options: ['标准冰', '少冰', '去芝士奶盖'],
    highlight: '泰国香水椰青水融合锡兰红茶与轻盈咸芝士奶盖',
  },
  {
    name: '荔荔兰香',
    aliases: ['粒粒兰香', '丽丽兰香'],
    category: 'fruit_tea',
    price_cny: 21,
    calories_kcal: 150,
    caffeine: 'low-medium',
    options: ['标准冰', '少冰', '三分糖'],
    highlight: '妃子笑荔枝果肉搭配兰香乌龙茶底',
  },
  {
    name: '富桂酒酿芋圆',
    aliases: ['富贵酒酿芋圆', '桂花酒酿芋圆'],
    category: 'specialty',
    price_cny: 24,
    calories_kcal: 290,
    caffeine: 'none',
    options: ['热', '温', '标准冰', '少冰'],
    highlight: '金桂酿造孝感米酒配手搓荔浦小芋圆（无咖啡因）',
  },
  {
    name: '桃桃气泡饮',
    aliases: ['淘淘气泡饮', '逃逃气泡饮', '蜜桃气泡水'],
    category: 'sparkling',
    price_cny: 17,
    calories_kcal: 110,
    caffeine: 'none',
    options: ['标准冰', '少冰'],
    highlight: '阳山水蜜桃果汁融合绵密气泡水（零咖啡因）',
  },
  {
    name: '鲜气杨梅手摇冰茶',
    aliases: ['仙气杨梅手摇冰茶', '杨梅手摇冰茶'],
    category: 'fruit_tea',
    price_cny: 22,
    calories_kcal: 145,
    caffeine: 'low',
    options: ['标准冰', '少冰', '三分糖'],
    highlight: '仙居东魁杨梅鲜果手摇配茉莉毛尖',
  },
  {
    name: '桃喜奶乌',
    aliases: ['讨喜奶屋', '桃喜乌龙奶茶'],
    category: 'milk_tea',
    price_cny: 20,
    calories_kcal: 195,
    caffeine: 'medium',
    options: ['标准冰', '少冰', '去冰', '热', '换燕麦奶(+¥3)'],
    highlight: '白桃果香乌龙配丝滑牧场牛乳',
  },
  {
    name: '百香芒芒',
    aliases: ['百香茫茫', '百香果芒果冰茶'],
    category: 'fruit_tea',
    price_cny: 18,
    calories_kcal: 140,
    caffeine: 'low',
    options: ['标准冰', '少冰', '五分糖'],
    highlight: '台农芒果泥配黄金百香果与四季春茶底',
  },
  {
    name: '三拼霸霸奶茶',
    aliases: ['三拼爸爸奶茶', '三拼奶茶'],
    category: 'milk_tea',
    price_cny: 21,
    calories_kcal: 320,
    caffeine: 'medium',
    options: ['标准冰', '少冰', '去冰', '热', '三分糖'],
    highlight: '黑糖珍珠+芋圆+仙草冻经典三拼锡兰牛乳茶',
  },
]);

const nullableString = {
  type: ['string', 'null'],
};

const nullableBoolean = {
  type: ['boolean', 'null'],
};

export const toolDefinitions = [
  {
    type: 'function',
    name: 'get_current_time',
    description: '获取指定时区的当前本地日期、时间和星期。time_zone 为空时使用会话默认时区。',
    parameters: {
      type: 'object',
      properties: {
        time_zone: nullableString,
      },
      required: ['time_zone'],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    type: 'function',
    name: 'get_weather',
    description: '查询地点当前天气和未来天气。location 为空时使用会话默认城市；days 为空时返回默认天数。地点不明确时会返回候选城市并请求澄清。',
    parameters: {
      type: 'object',
      properties: {
        location: nullableString,
        days: { type: ['integer', 'null'], minimum: 1, maximum: 7 },
      },
      required: ['location', 'days'],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    type: 'function',
    name: 'calculate',
    description: '安全计算包含加减乘除、乘方、百分号和括号的算式。',
    parameters: {
      type: 'object',
      properties: {
        expression: { type: 'string', minLength: 1, maxLength: MAX_EXPRESSION_LENGTH },
      },
      required: ['expression'],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    type: 'function',
    name: 'lookup_beverage_menu',
    description: '查询门店新茶饮与精品咖啡菜单（含 12 款招牌饮品价格、热量、咖啡因、换燕麦奶/甜度选项），自动纠偏常见语音同音误识（如星辰厚乳拿铁→星尘厚乳拿铁、盐运大红袍→岩韵大红袍）。',
    parameters: {
      type: 'object',
      properties: {
        query: nullableString,
        category: nullableString,
      },
      required: ['query', 'category'],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    type: 'function',
    name: 'preview_service_order',
    description: '生成门店饮品预订、智能座舱控制预约或全球客服售后工单的待确认预览草稿（仅生成预览，不直接落库扣款；明确展示语音打断不等于事务回滚）。',
    parameters: {
      type: 'object',
      properties: {
        scenario: { type: 'string', minLength: 1, maxLength: 40 },
        item_name: { type: 'string', minLength: 1, maxLength: 120 },
        quantity: { type: 'integer', minimum: 1, maximum: 500 },
        notes: nullableString,
      },
      required: ['scenario', 'item_name', 'quantity', 'notes'],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    type: 'function',
    name: 'inspect_store_shelf',
    description: '只读巡检单店（Store Agent）3D 货架、电子价签（ESL）与 900 秒证据新鲜度状态，对应 Observe -> Review -> Assign -> Verify 流程；不执行改价或审批写入。',
    parameters: {
      type: 'object',
      properties: {
        sku_or_shelf: nullableString,
        scenario: { type: ['string', 'null'], enum: ['normal', 'stale', 'no_stock', null] },
      },
      required: ['sku_or_shelf', 'scenario'],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    type: 'function',
    name: 'query_external_retail_signals',
    description: '只读查询 Microsoft Web IQ 外部公开实时零售信号（当地天气热浪、周边活动、公开食品安全召回、公开道路与物流中断）；严禁用于查询内部仓库或供应商库存。',
    parameters: {
      type: 'object',
      properties: {
        location: nullableString,
        sku_name: nullableString,
        simulate_recall: nullableBoolean,
      },
      required: ['location', 'sku_name', 'simulate_recall'],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    type: 'function',
    name: 'query_cross_org_inventory',
    description: '只读查询跨组织库存：零售商侧 Microsoft Fabric（Eventhouse 缺货遥测、区域配送中心与周边门店库存）与供应商侧 Azure Databricks（Unity Catalog Delta Sharing 脱敏授权 ATP 与备用仓 ETA）。',
    parameters: {
      type: 'object',
      properties: {
        sku_id: nullableString,
        viewer_role: { type: ['string', 'null'], enum: ['retailer_partner', 'supplier_ops', null] },
      },
      required: ['sku_id', 'viewer_role'],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    type: 'function',
    name: 'draft_replenishment_proposal',
    description: '仅生成待人工审批的补货建议草稿（approval_required=true, write_executed=false），附带 scenario_revision 与确定性 action_hash；严禁执行采购下单、付款、改价或最终审批，遇到食品安全召回触发 AP2 熔断阻止。',
    parameters: {
      type: 'object',
      properties: {
        sku_id: { type: 'string', minLength: 1, maxLength: 64 },
        quantity_cases: { type: 'integer', minimum: 1, maximum: 5000 },
        destination_store: nullableString,
        simulate_recall: nullableBoolean,
      },
      required: ['sku_id', 'quantity_cases', 'destination_store', 'simulate_recall'],
      additionalProperties: false,
    },
    strict: true,
  },
];

function errorResult(code, message, details = undefined) {
  const error = { code, message };
  if (details !== undefined) error.details = details;
  return { ok: false, error };
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function validateArgs(name, args) {
  if (!isPlainObject(args)) {
    return errorResult('invalid_arguments', `${name} 的参数必须是 JSON 对象。`);
  }

  const allowed = {
    get_current_time: ['time_zone'],
    get_weather: ['location', 'days'],
    calculate: ['expression'],
    lookup_beverage_menu: ['query', 'category'],
    preview_service_order: ['scenario', 'item_name', 'quantity', 'notes'],
  }[name];
  if (!allowed) return errorResult('unknown_tool', `未知工具：${name}。`);

  const unknown = Object.keys(args).filter((key) => !allowed.includes(key));
  if (unknown.length > 0) {
    return errorResult('invalid_arguments', `${name} 包含未知参数：${unknown.join('、')}。`);
  }

  const missing = allowed.filter((key) => !Object.prototype.hasOwnProperty.call(args, key));
  if (missing.length > 0) {
    return errorResult('invalid_arguments', `${name} 缺少必需参数：${missing.join('、')}。`);
  }

  return null;
}

function validateNullableString(value, field, maxLength) {
  if (value !== null && typeof value !== 'string') {
    return errorResult('invalid_arguments', `${field} 必须是字符串或 null。`);
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.length === 0) return errorResult('invalid_arguments', `${field} 不能为空字符串。`);
    if (trimmed.length > maxLength) return errorResult('invalid_arguments', `${field} 超过 ${maxLength} 个字符。`);
  }
  return null;
}

function validateTimeZone(value) {
  const validation = validateNullableString(value, 'time_zone', 100);
  if (validation) return validation;
  if (value === null) return null;
  try {
    // Constructing the formatter is the platform-supported timezone validation.
    new Intl.DateTimeFormat('zh-CN', { timeZone: value }).format();
  } catch {
    return errorResult('invalid_time_zone', `无法识别时区：${value}。`);
  }
  return null;
}

function normalizeContext(context) {
  return isPlainObject(context) ? context : {};
}

function formatTimeParts(date, timeZone) {
  const formatter = new Intl.DateTimeFormat('zh-CN', {
    timeZone,
    calendar: 'gregory',
    numberingSystem: 'latn',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'long',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const parts = Object.fromEntries(
    formatter.formatToParts(date)
      .filter((part) => part.type !== 'literal')
      .map((part) => [part.type, part.value]),
  );
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour}:${parts.minute}:${parts.second}`,
    weekday: parts.weekday,
    local: `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}:${parts.second}`,
  };
}

function getCurrentTime(args, context) {
  const validation = validateArgs('get_current_time', args);
  if (validation) return validation;
  const timezoneValidation = validateTimeZone(args.time_zone);
  if (timezoneValidation) return timezoneValidation;

  const ctx = normalizeContext(context);
  const timeZone = args.time_zone ?? (typeof ctx.timeZone === 'string' && ctx.timeZone.trim() ? ctx.timeZone.trim() : DEFAULT_TIME_ZONE);
  const inheritedValidation = validateTimeZone(timeZone);
  if (inheritedValidation) return inheritedValidation;
  const now = ctx.now instanceof Date ? ctx.now : new Date();
  if (Number.isNaN(now.getTime())) return errorResult('clock_error', '当前时间不可用。');
  const parts = formatTimeParts(now, timeZone);
  return {
    ok: true,
    time_zone: timeZone,
    date: parts.date,
    time: parts.time,
    weekday: parts.weekday,
    local: parts.local,
    utc: now.toISOString(),
  };
}

function normalizeName(value) {
  return String(value ?? '').trim().toLocaleLowerCase().replace(/[\s,，、]+/gu, '');
}

function hasChinese(value) {
  return /[\u3400-\u9fff]/u.test(value);
}

function candidateFromResult(result) {
  if (!result || typeof result !== 'object') return null;
  if (!Number.isFinite(Number(result.latitude)) || !Number.isFinite(Number(result.longitude))) return null;
  const population = Number(result.population);
  return {
    name: typeof result.name === 'string' ? result.name : '',
    country: typeof result.country === 'string' ? result.country : '',
    country_code: typeof result.country_code === 'string' ? result.country_code : undefined,
    admin1: typeof result.admin1 === 'string' ? result.admin1 : undefined,
    admin2: typeof result.admin2 === 'string' ? result.admin2 : undefined,
    feature_code: typeof result.feature_code === 'string' ? result.feature_code : undefined,
    population: Number.isFinite(population) && population > 0 ? population : null,
    latitude: Number(result.latitude),
    longitude: Number(result.longitude),
    timezone: typeof result.timezone === 'string' ? result.timezone : undefined,
  };
}

function candidateLabel(candidate) {
  return [candidate.name, candidate.admin1, candidate.admin2, candidate.country].filter(Boolean).join('，');
}

function dedupeCandidates(candidates) {
  const seen = new Set();
  return candidates.filter((candidate) => {
    const key = `${candidate.name}|${candidate.country}|${candidate.admin1}|${candidate.latitude.toFixed(4)}|${candidate.longitude.toFixed(4)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function isClearlySamePlace(a, b) {
  return normalizeName(a.name) === normalizeName(b.name)
    && normalizeName(a.country) === normalizeName(b.country)
    && Math.abs(a.latitude - b.latitude) < 0.01
    && Math.abs(a.longitude - b.longitude) < 0.01;
}

function normalizePlaceName(value) {
  return normalizeName(value).replace(/(?:特别行政区|自治区|自治州|地区|省|市|州|县|区)$/u, '');
}

function splitQueryParts(query) {
  return String(query).split(/[,，、/|;；]+/u).map((part) => part.trim()).filter(Boolean);
}

function geocodingSearchTerm(query) {
  const firstPart = splitQueryParts(query)[0] ?? String(query).trim();
  return firstPart.replace(/(?:特别行政区|自治区|自治州|地区|省|市|州|县|区)$/u, '') || firstPart;
}

function isCredibleAdminCenter(candidate) {
  return /^(?:PPLC|PPLA(?:2)?)$/u.test(candidate.feature_code ?? '')
    || (candidate.admin1 && normalizePlaceName(candidate.admin1) === normalizePlaceName(candidate.name));
}

function isQualifiedCandidate(candidate, queryParts) {
  return queryParts.every((part) => {
    const normalizedPart = normalizePlaceName(part);
    return [candidate.name, candidate.admin1, candidate.admin2, candidate.country, candidate.country_code]
      .filter(Boolean)
      .some((value) => {
        const normalizedValue = normalizePlaceName(value);
        return normalizedValue === normalizedPart
          || normalizedValue.includes(normalizedPart)
          || normalizedPart.includes(normalizedValue);
      });
  });
}

function chooseDominantCandidate(candidates) {
  const populated = candidates
    .filter((candidate) => Number.isFinite(candidate.population))
    .sort((a, b) => b.population - a.population);
  const top = populated[0];
  if (!top || top.population < 100_000 || !isCredibleAdminCenter(top)) return null;
  const others = candidates.filter((candidate) => candidate !== top);
  const competingMajor = others.some((candidate) => Number.isFinite(candidate.population) && candidate.population >= 100_000);
  if (competingMajor) return null;
  const knownSmaller = others.filter((candidate) => Number.isFinite(candidate.population) && candidate.population > 0);
  if (knownSmaller.some((candidate) => top.population < candidate.population * 20)) return null;
  const unknownAdminCenters = others.some((candidate) => !Number.isFinite(candidate.population) && isCredibleAdminCenter(candidate));
  if (unknownAdminCenters) return null;
  return top;
}

function chooseGeocodingCandidate(results, query) {
  const candidates = dedupeCandidates(results.map(candidateFromResult).filter(Boolean));
  if (candidates.length === 0) return { kind: 'not_found' };

  const queryParts = splitQueryParts(query);
  const normalizedQuery = normalizePlaceName(queryParts[0] ?? query);
  const exact = candidates.filter((candidate) => normalizePlaceName(candidate.name) === normalizedQuery);
  if (queryParts.length > 1) {
    const qualified = candidates.filter((candidate) => isQualifiedCandidate(candidate, queryParts));
    if (qualified.length === 0) return { kind: 'not_found' };
    if (qualified.length === 1) return { kind: 'selected', candidate: qualified[0] };
    const dominantQualified = chooseDominantCandidate(qualified);
    if (dominantQualified) return { kind: 'selected', candidate: dominantQualified };
    const firstQualified = qualified[0];
    if (qualified.every((candidate) => isClearlySamePlace(firstQualified, candidate))) {
      return { kind: 'selected', candidate: firstQualified };
    }
    return { kind: 'ambiguous', candidates: qualified.slice(0, 5) };
  }

  // A localized result can have a translated name (for example Shanghai -> 上海).
  // Only accept this fallback when there is a bounded candidate set and a clearly
  // dominant administrative center; a lone fuzzy result must fail closed.
  if (candidates.length > 1) {
    const dominant = chooseDominantCandidate(candidates);
    if (dominant) return { kind: 'selected', candidate: dominant };
  }
  if (exact.length === 1) return { kind: 'selected', candidate: exact[0] };
  if (exact.length > 1) {
    const first = exact[0];
    if (exact.every((candidate) => isClearlySamePlace(first, candidate))) {
      return { kind: 'selected', candidate: first };
    }
    const dominant = chooseDominantCandidate(exact);
    if (dominant) return { kind: 'selected', candidate: dominant };
    return { kind: 'ambiguous', candidates: exact.slice(0, 5) };
  }
  if (exact.length === 0) return { kind: 'not_found' };
  return { kind: 'ambiguous', candidates: candidates.slice(0, 5) };
}

function buildGeocodingUrl(query, language) {
  const url = new URL(GEOCODING_ENDPOINT);
  url.searchParams.set('name', query);
  url.searchParams.set('count', '5');
  url.searchParams.set('language', language);
  url.searchParams.set('format', 'json');
  return url.toString();
}

function buildForecastUrl(candidate, days) {
  const url = new URL(FORECAST_ENDPOINT);
  url.searchParams.set('latitude', String(candidate.latitude));
  url.searchParams.set('longitude', String(candidate.longitude));
  url.searchParams.set('current', [
    'temperature_2m',
    'relative_humidity_2m',
    'apparent_temperature',
    'is_day',
    'precipitation',
    'rain',
    'weather_code',
    'wind_speed_10m',
  ].join(','));
  url.searchParams.set('daily', [
    'temperature_2m_max',
    'temperature_2m_min',
    'precipitation_probability_max',
    'precipitation_sum',
    'rain_sum',
    'weather_code',
  ].join(','));
  url.searchParams.set('forecast_days', String(days));
  url.searchParams.set('timezone', 'auto');
  url.searchParams.set('temperature_unit', 'celsius');
  url.searchParams.set('wind_speed_unit', 'kmh');
  return url.toString();
}

function getFetch(context) {
  if (typeof context.fetch === 'function') return context.fetch;
  if (typeof globalThis.fetch === 'function') return globalThis.fetch.bind(globalThis);
  return null;
}

function makeCombinedTimeoutSignal(parentSignal, timeoutMs) {
  const controller = new AbortController();
  let timedOut = false;
  let timer;
  const abortFromParent = () => controller.abort(parentSignal?.reason);
  if (parentSignal) {
    if (parentSignal.aborted) controller.abort(parentSignal.reason);
    else parentSignal.addEventListener('abort', abortFromParent, { once: true });
  }
  timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new Error('timeout'));
  }, timeoutMs);
  return {
    signal: controller.signal,
    timedOut: () => timedOut,
    cleanup: () => {
      clearTimeout(timer);
      parentSignal?.removeEventListener('abort', abortFromParent);
    },
  };
}

async function fetchJson(url, context, timeout) {
  if (!url.startsWith('https://geocoding-api.open-meteo.com/') && !url.startsWith('https://api.open-meteo.com/')) {
    return { ok: false, error: errorResult('unsafe_url', '天气请求地址不在允许的服务范围内。') };
  }
  if (context.signal?.aborted) return { ok: false, error: errorResult('aborted', '天气查询已取消。') };
  if (timeout.signal.aborted) {
    return {
      ok: false,
      error: timeout.timedOut()
        ? errorResult('weather_timeout', '天气服务请求超过 12 秒未返回。')
        : errorResult('aborted', '天气查询已取消。'),
    };
  }
  const fetchImpl = getFetch(context);
  if (!fetchImpl) return { ok: false, error: errorResult('weather_unavailable', '当前 Node.js 没有可用的 fetch。') };
  try {
    const response = await fetchImpl(url, {
      method: 'GET',
      headers: { accept: 'application/json' },
      signal: timeout.signal,
    });
    if (!response || !response.ok) {
      const status = response && Number.isFinite(response.status) ? response.status : undefined;
      return { ok: false, error: errorResult('weather_http_error', `天气服务返回了${status ? ` HTTP ${status}` : '错误响应'}。`) };
    }
    let payload;
    try {
      payload = await response.json();
    } catch {
      return { ok: false, error: errorResult('weather_invalid_response', '天气服务返回的内容不是有效 JSON。') };
    }
    return { ok: true, payload };
  } catch (error) {
    if (context.signal?.aborted) return { ok: false, error: errorResult('aborted', '天气查询已取消。') };
    if (timeout.timedOut()) return { ok: false, error: errorResult('weather_timeout', '天气服务请求超过 12 秒未返回。') };
    const message = error instanceof Error && error.message ? error.message : '网络请求失败';
    return { ok: false, error: errorResult('weather_fetch_failed', `天气服务请求失败：${message}`) };
  }
}

function numberOrNull(value) {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function textOrNull(value) {
  return typeof value === 'string' && value ? value : null;
}

function weatherDescription(code) {
  const number = Number(code);
  return WMO_DESCRIPTIONS.get(number) ?? (Number.isFinite(number) ? `天气代码 ${number}` : null);
}

function validateWeatherPayload(payload, days) {
  if (!payload || typeof payload !== 'object' || !payload.current || !payload.daily) {
    return errorResult('weather_invalid_response', '天气服务响应缺少当前或逐日数据。');
  }
  const current = payload.current;
  const daily = payload.daily;
  if (!Array.isArray(daily.time) || daily.time.length < days) {
    return errorResult('weather_invalid_response', '天气服务响应缺少完整的逐日数据。');
  }
  const fields = ['temperature_2m_max', 'temperature_2m_min', 'precipitation_probability_max', 'precipitation_sum', 'rain_sum', 'weather_code'];
  if (fields.some((field) => !Array.isArray(daily[field]) || daily[field].length < days)) {
    return errorResult('weather_invalid_response', '天气服务响应缺少逐日天气字段。');
  }
  return null;
}

function compactWeather(payload, candidate, days, query, sources, retrievedAt) {
  const current = payload.current;
  const daily = payload.daily;
  return {
    ok: true,
    location: {
      query,
      name: candidate.name,
      admin1: candidate.admin1 ?? null,
      country: candidate.country,
      latitude: candidate.latitude,
      longitude: candidate.longitude,
      timezone: textOrNull(payload.timezone) ?? candidate.timezone ?? null,
    },
    current: {
      time: textOrNull(current.time),
      temperature_c: numberOrNull(current.temperature_2m),
      apparent_temperature_c: numberOrNull(current.apparent_temperature),
      relative_humidity_percent: numberOrNull(current.relative_humidity_2m),
      weather_code: numberOrNull(current.weather_code),
      condition: weatherDescription(current.weather_code),
      precipitation_mm: numberOrNull(current.precipitation),
      rain_mm: numberOrNull(current.rain),
      wind_speed_kmh: numberOrNull(current.wind_speed_10m),
      is_day: current.is_day === null || current.is_day === undefined ? null : Boolean(Number(current.is_day)),
    },
    daily: daily.time.slice(0, days).map((date, index) => ({
      date: textOrNull(date),
      temperature_max_c: numberOrNull(daily.temperature_2m_max[index]),
      temperature_min_c: numberOrNull(daily.temperature_2m_min[index]),
      precipitation_probability_max_percent: numberOrNull(daily.precipitation_probability_max[index]),
      precipitation_sum_mm: numberOrNull(daily.precipitation_sum[index]),
      rain_sum_mm: numberOrNull(daily.rain_sum[index]),
      weather_code: numberOrNull(daily.weather_code[index]),
      condition: weatherDescription(daily.weather_code[index]),
    })),
    retrieved_at: retrievedAt,
    sources,
  };
}

async function getWeather(args, context) {
  const validation = validateArgs('get_weather', args);
  if (validation) return validation;
  const locationValidation = validateNullableString(args.location, 'location', MAX_LOCATION_LENGTH);
  if (locationValidation) return locationValidation;
  if (args.days !== null && (!Number.isInteger(args.days) || args.days < 1 || args.days > 7)) {
    return errorResult('invalid_arguments', 'days 必须是 1 到 7 之间的整数或 null。');
  }

  const ctx = normalizeContext(context);
  let query = args.location;
  if (query === null) query = typeof ctx.city === 'string' ? ctx.city.trim() : '';
  if (!query) {
    return errorResult('needs_location', '请先提供要查询的城市或地点。');
  }
  if (query.length > MAX_LOCATION_LENGTH) return errorResult('invalid_arguments', `location 超过 ${MAX_LOCATION_LENGTH} 个字符。`);
  const days = args.days ?? DEFAULT_FORECAST_DAYS;
  const timeout = makeCombinedTimeoutSignal(ctx.signal, WEATHER_TIMEOUT_MS);
  const sources = [];
  const retrievedAt = new Date().toISOString();
  const searchTerm = geocodingSearchTerm(query);
  try {
    let geocodeUrl = buildGeocodingUrl(searchTerm, 'zh');
    sources.push({ url: geocodeUrl, retrieved_at: retrievedAt });
    let geocode = await fetchJson(geocodeUrl, ctx, timeout);
    if (!geocode.ok) return geocode.error;
    let selection = chooseGeocodingCandidate(geocode.payload?.results ?? [], query);

    // Open-Meteo's result labels are localized, but a second English lookup helps
    // with translated names or qualifiers that the localized index cannot match.
    if (selection.kind === 'not_found' && (hasChinese(query) || splitQueryParts(query).length > 1)) {
      geocodeUrl = buildGeocodingUrl(searchTerm, 'en');
      sources.push({ url: geocodeUrl, retrieved_at: retrievedAt });
      geocode = await fetchJson(geocodeUrl, ctx, timeout);
      if (!geocode.ok) return geocode.error;
      selection = chooseGeocodingCandidate(geocode.payload?.results ?? [], query);
    }
    if (selection.kind === 'not_found') {
      return errorResult('location_not_found', `找不到地点：${query}。`, { sources });
    }
    if (selection.kind === 'ambiguous') {
      return errorResult('ambiguous_location', `地点“${query}”有多个匹配，请选择具体城市。`, {
        candidates: selection.candidates.map((candidate) => ({
          label: candidateLabel(candidate),
          name: candidate.name,
          admin1: candidate.admin1 ?? null,
          admin2: candidate.admin2 ?? null,
          country: candidate.country,
          feature_code: candidate.feature_code ?? null,
          population: candidate.population,
          latitude: candidate.latitude,
          longitude: candidate.longitude,
        })),
        sources,
      });
    }

    const candidate = selection.candidate;
    const forecastUrl = buildForecastUrl(candidate, days);
    sources.push({ url: forecastUrl, retrieved_at: retrievedAt });
    const forecast = await fetchJson(forecastUrl, ctx, timeout);
    if (!forecast.ok) return forecast.error;
    const payloadValidation = validateWeatherPayload(forecast.payload, days);
    if (payloadValidation) return payloadValidation;
    return compactWeather(forecast.payload, candidate, days, query, sources, retrievedAt);
  } finally {
    timeout.cleanup();
  }
}

class ExpressionParser {
  constructor(expression) {
    this.tokens = tokenize(expression);
    this.index = 0;
    this.depth = 0;
  }

  peek() {
    return this.tokens[this.index] ?? null;
  }

  consume(expected = undefined) {
    const token = this.peek();
    if (expected !== undefined && token !== expected) {
      throw new Error(`expected_${expected}`);
    }
    if (token !== null) this.index += 1;
    return token;
  }

  parse() {
    const value = this.parseExpression();
    if (this.peek() !== null) throw new Error('unexpected_token');
    return value;
  }

  parseExpression() {
    let value = this.parseTerm();
    while (this.peek() === '+' || this.peek() === '-') {
      const operator = this.consume();
      const right = this.parseTerm();
      value = operator === '+' ? value + right : value - right;
      assertFinite(value);
    }
    return value;
  }

  parseTerm() {
    let value = this.parseUnary();
    while (true) {
      const operator = this.peek();
      if (operator !== '*' && operator !== '/' && operator !== '%') break;
      if (operator === '%' && !this.nextTokenStartsPrimary(1)) break;
      this.consume();
      const right = this.parseUnary();
      if (operator === '*') value *= right;
      else if (operator === '/') {
        if (right === 0) throw new Error('division_by_zero');
        value /= right;
      } else {
        if (right === 0) throw new Error('modulo_by_zero');
        value %= right;
      }
      assertFinite(value);
    }
    return value;
  }

  nextTokenStartsPrimary(offset = 0) {
    const token = this.tokens[this.index + offset];
    return token === '(' || typeof token === 'number' || (typeof token === 'string' && /^(?:\d|\.)/u.test(token));
  }

  parseUnary() {
    if (this.peek() === '+') {
      this.consume();
      return this.parseUnary();
    }
    if (this.peek() === '-') {
      this.consume();
      const value = -this.parseUnary();
      assertFinite(value);
      return value;
    }
    return this.parsePower();
  }

  parsePower() {
    let value = this.parsePostfix();
    if (this.peek() === '^') {
      this.consume();
      const exponent = this.parseUnary();
      if (Math.abs(exponent) > 1000) throw new Error('exponent_too_large');
      value = value ** exponent;
      assertFinite(value);
    }
    return value;
  }

  parsePostfix() {
    let value = this.parsePrimary();
    while (this.peek() === '%' && !this.nextTokenStartsPrimary(1)) {
      this.consume();
      value /= 100;
      assertFinite(value);
    }
    return value;
  }

  parsePrimary() {
    const token = this.peek();
    if (token === '(') {
      this.consume();
      this.depth += 1;
      if (this.depth > 50) throw new Error('parentheses_too_deep');
      const value = this.parseExpression();
      this.consume(')');
      this.depth -= 1;
      return value;
    }
    if (typeof token === 'number') {
      this.consume();
      return token;
    }
    throw new Error('expected_number');
  }
}

function tokenize(expression) {
  const tokens = [];
  let index = 0;
  while (index < expression.length) {
    const character = expression[index];
    if (/\s/u.test(character)) {
      index += 1;
      continue;
    }
    if ('+-*/^()%'.includes(character)) {
      tokens.push(character);
      index += 1;
      continue;
    }
    if (/\d|\./u.test(character)) {
      const start = index;
      let digitsBefore = 0;
      while (/\d/u.test(expression[index] ?? '')) {
        index += 1;
        digitsBefore += 1;
      }
      let digitsAfter = 0;
      if (expression[index] === '.') {
        index += 1;
        while (/\d/u.test(expression[index] ?? '')) {
          index += 1;
          digitsAfter += 1;
        }
      }
      if (digitsBefore === 0 && digitsAfter === 0) throw new Error('invalid_number');
      const raw = expression.slice(start, index);
      const value = Number(raw);
      if (!Number.isFinite(value)) throw new Error('invalid_number');
      tokens.push(value);
      continue;
    }
    throw new Error('invalid_character');
  }
  if (tokens.length === 0) throw new Error('empty_expression');
  if (tokens.length > 200) throw new Error('expression_too_complex');
  return tokens;
}

function assertFinite(value) {
  if (!Number.isFinite(value)) throw new Error('non_finite_result');
}

function calculate(args) {
  const validation = validateArgs('calculate', args);
  if (validation) return validation;
  if (typeof args.expression !== 'string') return errorResult('invalid_arguments', 'expression 必须是字符串。');
  if (args.expression.trim().length === 0) return errorResult('invalid_arguments', 'expression 不能为空。');
  if (args.expression.length > MAX_EXPRESSION_LENGTH) return errorResult('invalid_arguments', `expression 超过 ${MAX_EXPRESSION_LENGTH} 个字符。`);
  try {
    const value = new ExpressionParser(args.expression).parse();
    assertFinite(value);
    return { ok: true, expression: args.expression, value };
  } catch (error) {
    const code = error instanceof Error && error.message ? error.message : 'invalid_expression';
    const messages = {
      division_by_zero: '算式不能除以零。',
      modulo_by_zero: '算式不能对零取模。',
      invalid_character: '算式包含不支持的字符。',
      invalid_number: '算式包含无效数字。',
      empty_expression: '算式不能为空。',
      unexpected_token: '算式中有多余内容。',
      expected_number: '算式缺少数字。',
      exponent_too_large: '乘方指数过大。',
      parentheses_too_deep: '算式括号嵌套过深。',
      expression_too_complex: '算式过于复杂。',
      non_finite_result: '算式结果超出可表示范围。',
    };
    if (code.startsWith('expected_')) return errorResult('invalid_expression', '算式语法错误。');
    return errorResult(code === 'invalid_character' ? code : 'invalid_expression', messages[code] ?? '算式语法错误。');
  }
}

function matchBeverageItem(rawText) {
  const q = String(rawText || '').trim().toLowerCase();
  if (!q) return null;
  for (const item of BEVERAGE_CATALOG) {
    if (item.name.toLowerCase() === q || q.includes(item.name.toLowerCase()) || item.name.toLowerCase().includes(q)) {
      return { item, homophoneNormalized: false, matchedAlias: null };
    }
    for (const alias of item.aliases) {
      if (alias.toLowerCase() === q || q.includes(alias.toLowerCase()) || alias.toLowerCase().includes(q)) {
        return { item, homophoneNormalized: true, matchedAlias: alias };
      }
    }
  }
  return null;
}

function lookupBeverageMenu(args) {
  const validation = validateArgs('lookup_beverage_menu', args);
  if (validation) return validation;
  const queryValidation = validateNullableString(args.query, 'query', 80);
  if (queryValidation) return queryValidation;
  const categoryValidation = validateNullableString(args.category, 'category', 40);
  if (categoryValidation) return categoryValidation;

  const query = typeof args.query === 'string' ? args.query.trim() : null;
  const category = typeof args.category === 'string' ? args.category.trim().toLowerCase() : null;
  const matchedCorrections = [];
  let items = [...BEVERAGE_CATALOG];

  if (category) {
    items = items.filter((item) => item.category === category);
  }

  if (query) {
    const tokens = query.split(/[、，,/\s和与及]+/u).map((s) => s.trim()).filter(Boolean);
    const matchedSet = new Map();
    for (const token of (tokens.length ? tokens : [query])) {
      const hit = matchBeverageItem(token);
      if (hit) {
        matchedSet.set(hit.item.name, hit.item);
        if (hit.homophoneNormalized) {
          matchedCorrections.push({
            spoken_or_input: token,
            matched_alias: hit.matchedAlias,
            canonical_name: hit.item.name,
          });
        }
      }
    }
    if (matchedSet.size > 0) {
      items = Array.from(matchedSet.values());
    }
  }

  return {
    ok: true,
    query: query || 'all',
    category: category || 'all',
    total_matched: items.length,
    homophone_normalized: matchedCorrections.length > 0,
    corrections: matchedCorrections,
    items: items.map((item) => ({
      name: item.name,
      category: item.category,
      price_cny: item.price_cny,
      calories_kcal: item.calories_kcal,
      caffeine: item.caffeine,
      options: item.options,
      highlight: item.highlight,
    })),
  };
}

function previewServiceOrder(args) {
  const validation = validateArgs('preview_service_order', args);
  if (validation) return validation;
  if (typeof args.scenario !== 'string' || !args.scenario.trim()) {
    return errorResult('invalid_arguments', 'scenario 不能为空字符串。');
  }
  if (args.scenario.length > 40) return errorResult('invalid_arguments', 'scenario 超过 40 个字符。');
  if (typeof args.item_name !== 'string' || !args.item_name.trim()) {
    return errorResult('invalid_arguments', 'item_name 不能为空字符串。');
  }
  if (args.item_name.length > 120) return errorResult('invalid_arguments', 'item_name 超过 120 个字符。');
  const notesValidation = validateNullableString(args.notes, 'notes', 300);
  if (notesValidation) return notesValidation;
  if (!Number.isInteger(args.quantity) || args.quantity < 1 || args.quantity > 500) {
    return errorResult('invalid_arguments', 'quantity 需要介于 1 和 500');
  }

  const scenario = args.scenario.trim();
  const itemName = args.item_name.trim();
  const notes = typeof args.notes === 'string' ? args.notes.trim() : null;
  const quantity = args.quantity;
  const beverageHit = matchBeverageItem(itemName);
  const canonicalItemName = beverageHit ? beverageHit.item.name : itemName;
  const unitPriceCny = beverageHit ? beverageHit.item.price_cny : null;
  const oatMilkAddon = notes && /燕麦奶/u.test(notes) ? 3 : 0;
  const effectiveUnitCny = unitPriceCny !== null ? unitPriceCny + oatMilkAddon : null;
  const estimatedTotalCny = effectiveUnitCny !== null ? effectiveUnitCny * quantity : null;

  return {
    ok: true,
    draft_id: `DRAFT-${scenario.toUpperCase().slice(0, 6)}-${quantity}`,
    scenario,
    requested_item: itemName,
    canonical_item_name: canonicalItemName,
    homophone_normalized: Boolean(beverageHit && beverageHit.homophoneNormalized),
    quantity,
    unit_price_cny: effectiveUnitCny,
    estimated_total_cny: estimatedTotalCny,
    notes,
    committed: false,
    transaction_state: 'preview_requires_confirmation',
    barge_in_rollback_note: '语音打断仅停止当前语音播报，不会自动回滚或提交真实订单；需用户在界面或后续确认后才执行正式落库。',
  };
}

function validateRetailArgs(name, args, schema) {
  if (!isPlainObject(args)) {
    return { error: errorResult('invalid_arguments', `${name} 的参数必须是 JSON 对象。`) };
  }
  const allowed = Object.keys(schema);
  const unknown = Object.keys(args).filter((key) => !allowed.includes(key));
  if (unknown.length > 0) {
    return { error: errorResult('invalid_arguments', `${name} 包含未知参数：${unknown.join('、')}。`) };
  }
  const normalized = {};
  const forwarded = {};
  for (const [field, spec] of Object.entries(schema)) {
    const raw = Object.prototype.hasOwnProperty.call(args, field) ? args[field] : null;
    if (raw === undefined || raw === null) {
      if (spec.required) {
        return { error: errorResult('invalid_arguments', `${name} 缺少必需参数：${field}。`) };
      }
      normalized[field] = null;
      continue;
    }
    if (spec.type === 'string') {
      if (typeof raw !== 'string') {
        return { error: errorResult('invalid_arguments', `${field} 必须是字符串${spec.required ? '' : '或 null'}。`) };
      }
      const trimmed = raw.trim();
      if (trimmed.length === 0) {
        return { error: errorResult('invalid_arguments', `${field} 不能为空字符串。`) };
      }
      if (trimmed.length > spec.maxLength) {
        return { error: errorResult('invalid_arguments', `${field} 超过 ${spec.maxLength} 个字符。`) };
      }
      if (spec.enum && !spec.enum.includes(trimmed)) {
        return { error: errorResult('invalid_arguments', `${field} 必须是 ${spec.enum.join(' / ')} 之一。`) };
      }
      normalized[field] = trimmed;
      forwarded[field] = trimmed;
    } else if (spec.type === 'boolean') {
      if (typeof raw !== 'boolean') {
        return { error: errorResult('invalid_arguments', `${field} 必须是布尔值或 null。`) };
      }
      normalized[field] = raw;
      forwarded[field] = raw;
    } else if (spec.type === 'integer') {
      if (!Number.isInteger(raw) || raw < spec.min || raw > spec.max) {
        return { error: errorResult('invalid_arguments', `${field} 必须是 ${spec.min} 到 ${spec.max} 之间的整数。`) };
      }
      normalized[field] = raw;
      forwarded[field] = raw;
    }
  }
  return { normalized, forwarded };
}

function resolveRetailBridgeEndpoint(context) {
  const raw = context.retailBridgeUrl !== undefined ? context.retailBridgeUrl : process.env.RETAIL_BRIDGE_URL;
  if (raw === undefined || raw === null) return { configured: false, endpoint: null };
  if (typeof raw !== 'string') {
    return { configured: true, error: errorResult('unsafe_retail_bridge_url', 'RETAIL_BRIDGE_URL 必须是有效的本地 http 或 https 地址。') };
  }
  const trimmed = raw.trim();
  if (!trimmed) return { configured: false, endpoint: null };
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { configured: true, error: errorResult('unsafe_retail_bridge_url', 'RETAIL_BRIDGE_URL 格式无效。') };
  }
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password || parsed.search || parsed.hash) {
    return { configured: true, error: errorResult('unsafe_retail_bridge_url', 'RETAIL_BRIDGE_URL 仅支持不含凭据或查询参数的 http(s) 地址。') };
  }
  const hostname = parsed.hostname.toLowerCase();
  const isLoopback = hostname === '127.0.0.1' || hostname === 'localhost' || hostname === '::1' || hostname === '[::1]';
  if (parsed.protocol === 'http:' && !isLoopback) {
    return { configured: true, error: errorResult('unsafe_retail_bridge_url', '非本机地址的 RETAIL_BRIDGE_URL 必须使用 https。') };
  }
  const basePath = parsed.pathname.replace(/\/+$/u, '');
  return {
    configured: true,
    endpoint: `${parsed.origin}${basePath}/api/retail-bridge/voice-tool`,
  };
}

async function forwardToRetailBridge(tool, forwardedArgs, context) {
  const resolved = resolveRetailBridgeEndpoint(context);
  if (!resolved.configured) return null;
  if (resolved.error) return resolved.error;
  if (context.signal?.aborted) return errorResult('aborted', '零售桥接请求已取消。');

  const fetchImpl = getFetch(context);
  if (!fetchImpl) return errorResult('retail_bridge_unavailable', '当前 Node.js 没有可用的 fetch。');

  const timeoutMs = Number.isInteger(context.retailBridgeTimeoutMs) && context.retailBridgeTimeoutMs > 0
    ? context.retailBridgeTimeoutMs
    : RETAIL_BRIDGE_TIMEOUT_MS;
  const timeout = makeCombinedTimeoutSignal(context.signal, timeoutMs);
  try {
    const response = await fetchImpl(resolved.endpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({ tool, arguments: forwardedArgs }),
      redirect: 'error',
      signal: timeout.signal,
    });
    if (!response || !response.ok) {
      const status = response && Number.isFinite(response.status) ? response.status : undefined;
      return errorResult('retail_bridge_http_error', `零售桥接服务返回了${status ? ` HTTP ${status}` : '错误响应'}。`);
    }
    let payload;
    try {
      payload = await response.json();
    } catch {
      return errorResult('retail_bridge_invalid_response', '零售桥接服务返回的内容不是有效 JSON。');
    }
    if (!isPlainObject(payload)) {
      return errorResult('retail_bridge_invalid_response', '零售桥接服务响应必须是 JSON 对象。');
    }
    if (payload.write_executed === true) {
      return errorResult('write_fence_violation', '零售桥接响应违反只读/仅草稿写围栏约束（write_executed 必须为 false）。');
    }
    if (tool === 'draft_replenishment_proposal' && payload.ok !== false && payload.approval_required === false) {
      return errorResult('write_fence_violation', '补货草稿违反人工审批约束（approval_required 必须为 true）。');
    }
    return payload;
  } catch (error) {
    if (context.signal?.aborted) return errorResult('aborted', '零售桥接请求已取消。');
    if (timeout.timedOut()) return errorResult('retail_bridge_timeout', '零售桥接服务请求超时。');
    const message = error instanceof Error && error.message ? error.message : '网络请求失败';
    return errorResult('retail_bridge_fetch_failed', `零售桥接服务请求失败：${message}`);
  } finally {
    timeout.cleanup();
  }
}

function resolveRetailSku(query, fallbackScenario = null) {
  if (typeof query === 'string' && query.trim()) {
    const lowered = query.trim().toLowerCase();
    for (const sku of RETAIL_STORE_CATALOG) {
      if (
        sku.sku_id.toLowerCase() === lowered
        || sku.sku_name.toLowerCase() === lowered
        || sku.shelf_id.toLowerCase() === lowered
        || sku.aliases.some((alias) => lowered === alias || lowered.includes(alias) || alias.includes(lowered))
      ) {
        return sku;
      }
    }
  }
  if (fallbackScenario === 'no_stock') return RETAIL_STORE_CATALOG[1];
  return RETAIL_STORE_CATALOG[0];
}

async function inspectStoreShelf(args, context) {
  const parsed = validateRetailArgs('inspect_store_shelf', args, {
    sku_or_shelf: { type: 'string', required: false, maxLength: 120 },
    scenario: { type: 'string', required: false, maxLength: 20, enum: ['normal', 'stale', 'no_stock'] },
  });
  if (parsed.error) return parsed.error;

  const bridged = await forwardToRetailBridge('inspect_store_shelf', parsed.forwarded, context);
  if (bridged) return bridged;

  const sku = resolveRetailSku(parsed.normalized.sku_or_shelf, parsed.normalized.scenario);
  const scenario = parsed.normalized.scenario ?? sku.default_scenario;
  const isStale = scenario === 'stale';
  const isNoStock = scenario === 'no_stock';

  const onShelfUnits = isNoStock ? 0 : (sku.on_shelf_units > 0 ? sku.on_shelf_units : 6);
  const backroomUnits = isNoStock ? 0 : (sku.backroom_units > 0 ? sku.backroom_units : 18);
  const evidenceAgeSeconds = isStale ? 1260 : (isNoStock ? 180 : 120);
  const evidenceFresh = evidenceAgeSeconds <= EVIDENCE_FRESHNESS_TTL_SECONDS;
  const eslStatus = isNoStock ? 'oos_alert' : (isStale ? 'verify_required' : 'online');
  const shelfStatus = isNoStock ? 'out_of_stock' : (isStale ? 'evidence_stale' : 'low_stock_normal');
  const actionGate = isStale
    ? 'REOBSERVE_BEFORE_ASSIGN'
    : (isNoStock ? 'CHECK_FABRIC_AND_SUPPLIER_DATABRICKS' : 'REVIEW_RESTOCK_OR_REPLENISHMENT_DRAFT');

  return {
    ok: true,
    mode: 'offline_fixture',
    domain: 'store_agent',
    store_id: RETAIL_STORE_ID,
    scenario,
    scenario_revision: RETAIL_SCENARIO_REVISION,
    workflow: 'Observe -> Review -> Assign -> Verify',
    shelf: {
      shelf_id: sku.shelf_id,
      aisle: sku.aisle,
      sku_id: sku.sku_id,
      sku_name: sku.sku_name,
      on_shelf_units: onShelfUnits,
      par_level_units: sku.par_level_units,
      backroom_units: backroomUnits,
      shelf_status: shelfStatus,
    },
    esl: {
      status: eslStatus,
      price_cny: sku.esl_price_cny,
      price_write_allowed: false,
    },
    evidence: {
      age_seconds: evidenceAgeSeconds,
      freshness_ttl_seconds: EVIDENCE_FRESHNESS_TTL_SECONDS,
      fresh: evidenceFresh,
      status: evidenceFresh ? 'fresh' : 'stale_requires_reobserve',
    },
    action_gate: actionGate,
    read_only: true,
    write_executed: false,
    approval_boundary: APPROVAL_BOUNDARY_NOTE,
  };
}

async function queryExternalRetailSignals(args, context) {
  const parsed = validateRetailArgs('query_external_retail_signals', args, {
    location: { type: 'string', required: false, maxLength: MAX_LOCATION_LENGTH },
    sku_name: { type: 'string', required: false, maxLength: 120 },
    simulate_recall: { type: 'boolean', required: false },
  });
  if (parsed.error) return parsed.error;

  const bridged = await forwardToRetailBridge('query_external_retail_signals', parsed.forwarded, context);
  if (bridged) return bridged;

  const location = parsed.normalized.location
    ?? (typeof context.city === 'string' && context.city.trim() ? context.city.trim() : 'Shanghai');
  const skuName = parsed.normalized.sku_name ?? RETAIL_STORE_CATALOG[0].sku_name;
  const simulateRecall = parsed.normalized.simulate_recall === true;

  return {
    ok: true,
    mode: 'offline_fixture',
    provider: 'Microsoft Web IQ',
    scope: 'external_public_web_only',
    location,
    sku_name: skuName,
    status: simulateRecall ? 'BLOCKED_BY_AP2_RECALL_BREAKER' : 'CLEAR',
    signals: {
      weather: {
        condition: 'Heatwave advisory (36C)',
        demand_impact: 'elevated_cold_beverage_demand',
      },
      local_events: [
        {
          name: 'Weekend Riverfront Expo & Marathon',
          distance_km: 1.4,
          expected_foot_traffic: 'high',
        },
      ],
      public_logistics: {
        status: 'minor_arterial_delay',
        note: 'Eastbound urban ring road construction adds approximately 25 minutes for morning deliveries.',
      },
      food_safety_recall: simulateRecall
        ? {
            active_recall: true,
            severity: 'critical',
            recall_notice_id: 'WEB-IQ-RECALL-2026-014',
            affected_item: skuName,
            summary: 'Public food-safety recall notice detected for this item; halt replenishment immediately.',
          }
        : {
            active_recall: false,
            severity: 'none',
            recall_notice_id: null,
            affected_item: null,
            summary: 'No active public food-safety recall detected.',
          },
    },
    ap2_circuit_breaker: simulateRecall
      ? {
          triggered: true,
          status: 'BLOCKED_BY_AP2_RECALL_BREAKER',
          reason: 'Public food-safety recall detected via Microsoft Web IQ; AP2 recall breaker blocks replenishment.',
        }
      : {
          triggered: false,
          status: 'CLEAR',
          reason: 'No public food-safety recall blocker.',
        },
    read_only: true,
    write_executed: false,
  };
}

async function queryCrossOrgInventory(args, context) {
  const parsed = validateRetailArgs('query_cross_org_inventory', args, {
    sku_id: { type: 'string', required: false, maxLength: 64 },
    viewer_role: { type: 'string', required: false, maxLength: 32, enum: ['retailer_partner', 'supplier_ops'] },
  });
  if (parsed.error) return parsed.error;

  const bridged = await forwardToRetailBridge('query_cross_org_inventory', parsed.forwarded, context);
  if (bridged) return bridged;

  const sku = resolveRetailSku(parsed.normalized.sku_id);
  const viewerRole = parsed.normalized.viewer_role ?? 'retailer_partner';
  const isSupplierOps = viewerRole === 'supplier_ops';

  const supplierDatabricks = {
    platform: 'Azure Databricks',
    role: 'supplier_data_warehouse',
    sharing_protocol: 'Unity Catalog Delta Sharing',
    unity_catalog_masked: !isSupplierOps,
    authorized_atp_cases: sku.authorized_atp_cases,
    alternate_depot: {
      depot_id: 'SUP-DEPOT-EAST-02',
      eta_hours: sku.alternate_depot_eta_hours,
    },
  };

  if (isSupplierOps) {
    supplierDatabricks.supplier_unit_cost_cny = sku.supplier_unit_cost_cny;
    supplierDatabricks.rival_retailer_allocations = sku.rival_retailer_allocations.map((entry) => ({ ...entry }));
  }

  return {
    ok: true,
    mode: 'offline_fixture',
    store_id: RETAIL_STORE_ID,
    sku_id: sku.sku_id,
    sku_name: sku.sku_name,
    viewer_role: viewerRole,
    retailer_fabric: {
      platform: 'Microsoft Fabric',
      role: 'retailer_data_warehouse',
      eventhouse_oos_signals: sku.eventhouse_oos_signals.map((entry) => ({ ...entry })),
      regional_dc: {
        dc_id: 'RDC-SH-EAST',
        available_cases: sku.dc_available_cases,
        eta_hours: 6,
      },
      nearby_stores: sku.nearby_stores.map((entry) => ({ ...entry })),
    },
    supplier_databricks: supplierDatabricks,
    read_only: true,
    write_executed: false,
    approval_boundary: APPROVAL_BOUNDARY_NOTE,
  };
}

function buildReplenishmentActionHash({ destinationStore, skuId, quantityCases, scenarioRevision, simulateRecall }) {
  const canonical = JSON.stringify({
    destination_store: destinationStore,
    quantity_cases: quantityCases,
    scenario_revision: scenarioRevision,
    simulate_recall: simulateRecall,
    sku_id: skuId,
  });
  return `sha256:${createHash('sha256').update(canonical).digest('hex')}`;
}

async function draftReplenishmentProposal(args, context) {
  const parsed = validateRetailArgs('draft_replenishment_proposal', args, {
    sku_id: { type: 'string', required: true, maxLength: 64 },
    quantity_cases: { type: 'integer', required: true, min: 1, max: 5000 },
    destination_store: { type: 'string', required: false, maxLength: 64 },
    simulate_recall: { type: 'boolean', required: false },
  });
  if (parsed.error) return parsed.error;

  const bridged = await forwardToRetailBridge('draft_replenishment_proposal', parsed.forwarded, context);
  if (bridged) return bridged;

  const matchedSku = resolveRetailSku(parsed.normalized.sku_id);
  const canonicalSkuId = parsed.normalized.sku_id;
  const quantityCases = parsed.normalized.quantity_cases;
  const destinationStore = parsed.normalized.destination_store ?? RETAIL_STORE_ID;
  const simulateRecall = parsed.normalized.simulate_recall === true;
  const scenarioRevision = RETAIL_SCENARIO_REVISION;
  const actionHash = buildReplenishmentActionHash({
    destinationStore,
    skuId: canonicalSkuId,
    quantityCases,
    scenarioRevision,
    simulateRecall,
  });

  if (simulateRecall) {
    return {
      ok: true,
      mode: 'offline_fixture',
      status: 'BLOCKED_BY_AP2_RECALL_BREAKER',
      ap2_policy_decision: 'BLOCKED_BY_AP2_RECALL_BREAKER',
      can_submit_for_approval: false,
      approval_required: true,
      write_executed: false,
      scenario_revision: scenarioRevision,
      action_hash: actionHash,
      proposal: {
        destination_store: destinationStore,
        sku_id: canonicalSkuId,
        sku_name: matchedSku.sku_id.toLowerCase() === canonicalSkuId.toLowerCase() ? matchedSku.sku_name : canonicalSkuId,
        quantity_cases: quantityCases,
      },
      blocked_reason: 'Public food-safety recall detected via Microsoft Web IQ; AP2 recall circuit breaker halts replenishment.',
      spoken_confirmation_instruction: `${APPROVAL_BOUNDARY_NOTE}. Replenishment is blocked by the AP2 recall circuit breaker; no purchase order, payment, or ESL change was executed.`,
    };
  }

  return {
    ok: true,
    mode: 'offline_fixture',
    status: 'DRAFT_PENDING_HUMAN_APPROVAL',
    ap2_policy_decision: 'ALLOW_DRAFT_FOR_HUMAN_REVIEW',
    can_submit_for_approval: true,
    approval_required: true,
    write_executed: false,
    scenario_revision: scenarioRevision,
    action_hash: actionHash,
    workflow_stage: 'Review -> Assign -> Verify',
    proposal: {
      destination_store: destinationStore,
      sku_id: canonicalSkuId,
      sku_name: matchedSku.sku_id.toLowerCase() === canonicalSkuId.toLowerCase() ? matchedSku.sku_name : canonicalSkuId,
      quantity_cases: quantityCases,
      recommended_source: quantityCases <= matchedSku.dc_available_cases
        ? 'Retailer Fabric RDC-SH-EAST'
        : 'Retailer Fabric RDC-SH-EAST + Supplier Databricks SUP-DEPOT-EAST-02 (Unity Catalog ATP)',
    },
    spoken_confirmation_instruction: `${APPROVAL_BOUNDARY_NOTE}. This is a draft replenishment proposal only—no purchase order, payment, task approval, or ESL price change was executed. Please review and explicitly approve it in Store Agent / AP2.`,
  };
}

export async function executeTool(name, args, context = {
  timeZone: DEFAULT_TIME_ZONE,
  city: '',
  signal: undefined,
}) {
  if (typeof name !== 'string' || !TOOL_NAMES.has(name)) return errorResult('unknown_tool', `未知工具：${String(name)}。`);
  const ctx = normalizeContext(context);
  if (name === 'get_current_time') return getCurrentTime(args, ctx);
  if (name === 'get_weather') return getWeather(args, ctx);
  if (name === 'lookup_beverage_menu') return lookupBeverageMenu(args);
  if (name === 'preview_service_order') return previewServiceOrder(args);
  if (name === 'inspect_store_shelf') return inspectStoreShelf(args, ctx);
  if (name === 'query_external_retail_signals') return queryExternalRetailSignals(args, ctx);
  if (name === 'query_cross_org_inventory') return queryCrossOrgInventory(args, ctx);
  if (name === 'draft_replenishment_proposal') return draftReplenishmentProposal(args, ctx);
  return calculate(args);
}

export const __internal = {
  buildGeocodingUrl,
  buildForecastUrl,
  buildReplenishmentActionHash,
  chooseGeocodingCandidate,
  geocodingSearchTerm,
  resolveRetailBridgeEndpoint,
  tokenize,
};
