import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';

import { __internal, executeTool, toolDefinitions } from './tools.mjs';

test('tool definitions use strict Responses function schemas', () => {
  assert.deepEqual(toolDefinitions.map((tool) => tool.name), [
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
  for (const tool of toolDefinitions) {
    assert.equal(tool.type, 'function');
    assert.equal(tool.strict, true);
    assert.equal(tool.parameters.type, 'object');
    assert.equal(tool.parameters.additionalProperties, false);
    assert.deepEqual(tool.parameters.required, Object.keys(tool.parameters.properties));
  }
  assert.deepEqual(toolDefinitions[1].parameters.properties.days.type, ['integer', 'null']);
});

test('lookup_beverage_menu normalizes Slide 32 homophone beverage names', async () => {
  const result = await executeTool('lookup_beverage_menu', {
    query: '星辰厚乳拿铁、盐运大红袍',
    category: null,
  });
  assert.equal(result.ok, true);
  assert.equal(result.homophone_normalized, true);
  assert.equal(result.total_matched, 2);
  assert.deepEqual(result.items.map((item) => item.name), ['星尘厚乳拿铁', '岩韵大红袍']);
});

test('preview_service_order returns uncommitted preview with explicit barge-in transaction boundary', async () => {
  const result = await executeTool('preview_service_order', {
    scenario: 'coffee_retail',
    item_name: '星辰厚乳拿铁',
    quantity: 18,
    notes: '少冰，全部换燕麦奶',
  });
  assert.equal(result.ok, true);
  assert.equal(result.committed, false);
  assert.equal(result.transaction_state, 'preview_requires_confirmation');
  assert.equal(result.canonical_item_name, '星尘厚乳拿铁');
  assert.equal(result.homophone_normalized, true);
  assert.equal(result.unit_price_cny, 28);
  assert.equal(result.estimated_total_cny, 504);
});

test('calculate observes precedence, parentheses, powers, percentages, and modulo', async () => {
  assert.equal((await executeTool('calculate', { expression: '2 + 3 * 4' })).value, 14);
  assert.equal((await executeTool('calculate', { expression: '(2 + 3) * 4' })).value, 20);
  assert.equal((await executeTool('calculate', { expression: '2 ^ 3 ^ 2' })).value, 512);
  assert.equal((await executeTool('calculate', { expression: '50%' })).value, 0.5);
  assert.equal((await executeTool('calculate', { expression: '10 % 3' })).value, 1);
  assert.equal((await executeTool('calculate', { expression: '-2 ^ 2' })).value, -4);
});

test('calculate rejects code injection and unsafe or invalid arithmetic', async () => {
  for (const expression of [
    'process.exit()',
    '1; 2',
    'Function("return 1")()',
    '1 / 0',
    '2 ** 3',
    '9 ^ 1001',
  ]) {
    const result = await executeTool('calculate', { expression });
    assert.equal(result.ok, false, expression);
    assert.ok(result.error?.code, expression);
  }
  const unknown = await executeTool('missing_tool', {});
  assert.equal(unknown.error.code, 'unknown_tool');
  const extra = await executeTool('calculate', { expression: '1+1', extra: true });
  assert.equal(extra.error.code, 'invalid_arguments');
});

test('get_current_time uses the requested timezone and actual clock value', async () => {
  const result = await executeTool(
    'get_current_time',
    { time_zone: 'Asia/Shanghai' },
    { now: new Date('2026-09-20T00:00:00.000Z') },
  );
  assert.equal(result.ok, true);
  assert.equal(result.local, '2026-09-20 08:00:00');
  assert.equal(result.weekday, '星期日');
  assert.equal(result.time_zone, 'Asia/Shanghai');

  const invalid = await executeTool('get_current_time', { time_zone: 'Not/A_Timezone' });
  assert.equal(invalid.error.code, 'invalid_time_zone');
});

function jsonResponse(payload, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() {
      return payload;
    },
  };
}

test('get_weather uses bounded Open-Meteo requests and returns compact current and daily data', async () => {
  const calls = [];
  const fetch = async (url, options) => {
    calls.push({ url: String(url), options });
    if (String(url).startsWith('https://geocoding-api.open-meteo.com/')) {
      return jsonResponse({
        results: [{
          name: '上海',
          country: '中国',
          country_code: 'CN',
          admin1: '上海市',
          latitude: 31.2304,
          longitude: 121.4737,
          timezone: 'Asia/Shanghai',
        }],
      });
    }
    assert.ok(String(url).startsWith('https://api.open-meteo.com/'));
    return jsonResponse({
      timezone: 'Asia/Shanghai',
      current: {
        time: '2026-09-20T12:00',
        temperature_2m: 26.4,
        relative_humidity_2m: 70,
        apparent_temperature: 28.1,
        is_day: 1,
        precipitation: 0.1,
        rain: 0.1,
        weather_code: 61,
        wind_speed_10m: 11.2,
      },
      daily: {
        time: ['2026-09-20', '2026-09-21'],
        temperature_2m_max: [28, 29],
        temperature_2m_min: [23, 24],
        precipitation_probability_max: [60, 35],
        precipitation_sum: [2.1, 0.3],
        rain_sum: [2.1, 0.3],
        weather_code: [61, 2],
      },
    });
  };

  const result = await executeTool('get_weather', { location: '上海', days: 2 }, { fetch });
  assert.equal(result.ok, true);
  assert.equal(result.location.name, '上海');
  assert.equal(result.current.temperature_c, 26.4);
  assert.equal(result.current.condition, '小雨');
  assert.equal(result.daily.length, 2);
  assert.equal(result.daily[0].precipitation_probability_max_percent, 60);
  assert.equal(result.sources.length, 2);
  assert.match(result.sources[0].url, /^https:\/\/geocoding-api\.open-meteo\.com\//);
  assert.match(result.sources[1].url, /^https:\/\/api\.open-meteo\.com\//);
  assert.ok(result.retrieved_at);
  assert.equal(calls.length, 2);
  for (const call of calls) assert.ok(call.options.signal instanceof AbortSignal);
});

test('get_weather asks for clarification for ambiguous locations and needs a location when none is available', async () => {
  const fetch = async (url) => {
    assert.match(String(url), /^https:\/\/geocoding-api\.open-meteo\.com\//);
    return jsonResponse({
      results: [
        { name: 'Springfield', country: 'United States', admin1: 'Illinois', latitude: 39.8, longitude: -89.6 },
        { name: 'Springfield', country: 'United States', admin1: 'Missouri', latitude: 37.2, longitude: -93.3 },
      ],
    });
  };
  const ambiguous = await executeTool('get_weather', { location: 'Springfield', days: 1 }, { fetch });
  assert.equal(ambiguous.error.code, 'ambiguous_location');
  assert.equal(ambiguous.error.details.candidates.length, 2);

  const missing = await executeTool('get_weather', { location: null, days: null }, { fetch });
  assert.equal(missing.error.code, 'needs_location');
});

test('geocoding prefers a dominant major city over same-name villages', () => {
  const selection = __internal.chooseGeocodingCandidate([
    {
      name: '上海', country: '中国', admin1: '上海市', admin2: '上海市',
      feature_code: 'PPLA', population: 24_874_500, latitude: 31.22222, longitude: 121.45806,
    },
    { name: '上海', country: '中国', admin1: '浙江', admin2: '绍兴市', feature_code: 'PPL', latitude: 29.32955, longitude: 121.05804 },
    { name: '上海', country: '中国', admin1: '云南', admin2: '丽江市', feature_code: 'PPL', latitude: 27.0741, longitude: 100.107 },
  ], '上海');
  assert.equal(selection.kind, 'selected');
  assert.equal(selection.candidate.admin1, '上海市');

  const qualified = __internal.chooseGeocodingCandidate([
    { name: 'Springfield', country: 'United States', admin1: 'Illinois', latitude: 39.8, longitude: -89.6 },
    { name: 'Springfield', country: 'United States', admin1: 'Missouri', latitude: 37.2, longitude: -93.3 },
  ], 'Springfield, Illinois');
  assert.equal(qualified.kind, 'selected');
  assert.equal(qualified.candidate.admin1, 'Illinois');
});

test('geocoding normalizes Chinese suffixes and fails closed on unrelated or unqualified results', () => {
  assert.equal(__internal.geocodingSearchTerm('上海市'), '上海');
  assert.equal(__internal.geocodingSearchTerm('上海市，中国'), '上海');
  assert.equal(__internal.geocodingSearchTerm('Springfield, Illinois'), 'Springfield');

  const unrelated = __internal.chooseGeocodingCandidate([
    { name: 'Unrelated Place', country: 'United States', latitude: 40, longitude: -90 },
  ], '上海市');
  assert.equal(unrelated.kind, 'not_found');

  const wrongCountry = __internal.chooseGeocodingCandidate([
    { name: 'Shanghai', country: 'United States', admin1: 'Illinois', latitude: 41, longitude: -90 },
  ], '上海，中国');
  assert.equal(wrongCountry.kind, 'not_found');
});

test('get_weather validates day bounds before any network request', async () => {
  let called = false;
  const fetch = async () => {
    called = true;
    return jsonResponse({});
  };
  const result = await executeTool('get_weather', { location: '上海', days: 8 }, { fetch });
  assert.equal(result.error.code, 'invalid_arguments');
  assert.equal(called, false);
});

test('inspect_store_shelf returns grounded demo-store-014 shelf, ESL, and 900s freshness states offline', async () => {
  const normal = await executeTool('inspect_store_shelf', { sku_or_shelf: 'Oat Drink 1L', scenario: 'normal' }, { retailBridgeUrl: '' });
  assert.equal(normal.ok, true);
  assert.equal(normal.mode, 'offline_fixture');
  assert.equal(normal.store_id, 'demo-store-014');
  assert.equal(normal.shelf.shelf_id, 'A3');
  assert.equal(normal.shelf.sku_name, 'Oat Drink 1L');
  assert.equal(normal.evidence.freshness_ttl_seconds, 900);
  assert.equal(normal.evidence.fresh, true);
  assert.equal(normal.esl.price_write_allowed, false);
  assert.equal(normal.read_only, true);
  assert.equal(normal.write_executed, false);

  const noStock = await executeTool('inspect_store_shelf', { sku_or_shelf: 'A2' }, { retailBridgeUrl: '' });
  assert.equal(noStock.ok, true);
  assert.equal(noStock.scenario, 'no_stock');
  assert.equal(noStock.shelf.shelf_id, 'A2');
  assert.equal(noStock.shelf.sku_name, 'Sparkling Water 500ml');
  assert.equal(noStock.shelf.on_shelf_units, 0);
  assert.equal(noStock.esl.status, 'oos_alert');
  assert.equal(noStock.write_executed, false);

  const stale = await executeTool('inspect_store_shelf', { sku_or_shelf: 'A3', scenario: 'stale' }, { retailBridgeUrl: '' });
  assert.equal(stale.ok, true);
  assert.equal(stale.evidence.fresh, false);
  assert.ok(stale.evidence.age_seconds > 900);
  assert.equal(stale.action_gate, 'REOBSERVE_BEFORE_ASSIGN');
});

test('query_external_retail_signals enforces external-only Web IQ scope and AP2 recall circuit breaker', async () => {
  const clear = await executeTool(
    'query_external_retail_signals',
    { location: 'Shanghai', sku_name: 'Oat Drink 1L', simulate_recall: false },
    { retailBridgeUrl: '' },
  );
  assert.equal(clear.ok, true);
  assert.equal(clear.provider, 'Microsoft Web IQ');
  assert.equal(clear.scope, 'external_public_web_only');
  assert.equal(clear.status, 'CLEAR');
  assert.equal(clear.signals.food_safety_recall.active_recall, false);
  assert.equal(clear.read_only, true);
  assert.equal(clear.write_executed, false);
  assert.ok(!JSON.stringify(clear).includes('authorized_atp_cases'));
  assert.ok(!JSON.stringify(clear).includes('regional_dc'));

  const recalled = await executeTool(
    'query_external_retail_signals',
    { location: 'Shanghai', sku_name: 'Oat Drink 1L', simulate_recall: true },
    { retailBridgeUrl: '' },
  );
  assert.equal(recalled.ok, true);
  assert.equal(recalled.scope, 'external_public_web_only');
  assert.equal(recalled.status, 'BLOCKED_BY_AP2_RECALL_BREAKER');
  assert.equal(recalled.ap2_circuit_breaker.triggered, true);
  assert.equal(recalled.signals.food_safety_recall.active_recall, true);
  assert.equal(recalled.write_executed, false);
});

test('query_cross_org_inventory separates Retailer Fabric and Supplier Databricks with strict retailer_partner masking', async () => {
  const partnerView = await executeTool(
    'query_cross_org_inventory',
    { sku_id: 'SKU-SPK-500', viewer_role: 'retailer_partner' },
    { retailBridgeUrl: '' },
  );
  assert.equal(partnerView.ok, true);
  assert.equal(partnerView.retailer_fabric.platform, 'Microsoft Fabric');
  assert.equal(partnerView.retailer_fabric.role, 'retailer_data_warehouse');
  assert.equal(partnerView.supplier_databricks.platform, 'Azure Databricks');
  assert.equal(partnerView.supplier_databricks.role, 'supplier_data_warehouse');
  assert.equal(partnerView.supplier_databricks.unity_catalog_masked, true);
  assert.equal(partnerView.supplier_databricks.authorized_atp_cases, 95);
  assert.equal(partnerView.supplier_databricks.supplier_unit_cost_cny, undefined);
  assert.equal(partnerView.supplier_databricks.rival_retailer_allocations, undefined);
  assert.ok(!JSON.stringify(partnerView).includes('supplier_unit_cost'));
  assert.ok(!JSON.stringify(partnerView).includes('rival'));
  assert.equal(partnerView.read_only, true);
  assert.equal(partnerView.write_executed, false);

  const supplierView = await executeTool(
    'query_cross_org_inventory',
    { sku_id: 'SKU-SPK-500', viewer_role: 'supplier_ops' },
    { retailBridgeUrl: '' },
  );
  assert.equal(supplierView.ok, true);
  assert.equal(supplierView.supplier_databricks.unity_catalog_masked, false);
  assert.equal(typeof supplierView.supplier_databricks.supplier_unit_cost_cny, 'number');
  assert.ok(Array.isArray(supplierView.supplier_databricks.rival_retailer_allocations));
  assert.equal(supplierView.write_executed, false);
});

test('draft_replenishment_proposal enforces hard write-fence, deterministic action_hash, and AP2 recall block', async () => {
  const draftA = await executeTool(
    'draft_replenishment_proposal',
    { sku_id: 'SKU-OAT-1L', quantity_cases: 12, destination_store: null, simulate_recall: false },
    { retailBridgeUrl: '' },
  );
  const draftB = await executeTool(
    'draft_replenishment_proposal',
    { sku_id: 'SKU-OAT-1L', quantity_cases: 12 },
    { retailBridgeUrl: '' },
  );
  assert.equal(draftA.ok, true);
  assert.equal(draftA.status, 'DRAFT_PENDING_HUMAN_APPROVAL');
  assert.equal(draftA.approval_required, true);
  assert.equal(draftA.write_executed, false);
  assert.ok(draftA.scenario_revision);
  assert.match(draftA.action_hash, /^sha256:[a-f0-9]{64}$/);
  assert.equal(draftA.action_hash, draftB.action_hash);
  assert.match(draftA.spoken_confirmation_instruction, /Advice never replaces your approval/);

  const blocked = await executeTool(
    'draft_replenishment_proposal',
    { sku_id: 'SKU-OAT-1L', quantity_cases: 12, simulate_recall: true },
    { retailBridgeUrl: '' },
  );
  assert.equal(blocked.ok, true);
  assert.equal(blocked.status, 'BLOCKED_BY_AP2_RECALL_BREAKER');
  assert.equal(blocked.can_submit_for_approval, false);
  assert.equal(blocked.approval_required, true);
  assert.equal(blocked.write_executed, false);
  assert.match(blocked.action_hash, /^sha256:[a-f0-9]{64}$/);
});

test('retail tools forward POST /api/retail-bridge/voice-tool when retailBridgeUrl is configured and enforce safety checks', async (t) => {
  const received = [];
  let nextResponse = {
    ok: true,
    mode: 'live_bridge',
    status: 'DRAFT_PENDING_HUMAN_APPROVAL',
    approval_required: true,
    write_executed: false,
    scenario_revision: 'live-rev-001',
    action_hash: 'sha256:0000000000000000000000000000000000000000000000000000000000000001',
  };
  const server = http.createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    received.push({ method: req.method, url: req.url, body: JSON.parse(raw) });
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(nextResponse));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  const forwarded = await executeTool(
    'draft_replenishment_proposal',
    { sku_id: 'SKU-OAT-1L', quantity_cases: 10, destination_store: 'demo-store-014', simulate_recall: false },
    { retailBridgeUrl: baseUrl },
  );
  assert.equal(forwarded.ok, true);
  assert.equal(forwarded.mode, 'live_bridge');
  assert.equal(forwarded.write_executed, false);
  assert.equal(received.length, 1);
  assert.equal(received[0].method, 'POST');
  assert.equal(received[0].url, '/api/retail-bridge/voice-tool');
  assert.deepEqual(received[0].body, {
    tool: 'draft_replenishment_proposal',
    arguments: {
      sku_id: 'SKU-OAT-1L',
      quantity_cases: 10,
      destination_store: 'demo-store-014',
      simulate_recall: false,
    },
  });

  // Environment variable fallback also forwards cleanly.
  const previousEnv = process.env.RETAIL_BRIDGE_URL;
  process.env.RETAIL_BRIDGE_URL = baseUrl;
  t.after(() => {
    if (previousEnv === undefined) delete process.env.RETAIL_BRIDGE_URL;
    else process.env.RETAIL_BRIDGE_URL = previousEnv;
  });
  const envForwarded = await executeTool('inspect_store_shelf', { sku_or_shelf: 'A3', scenario: 'normal' });
  assert.equal(envForwarded.ok, true);
  assert.equal(received.length, 2);
  assert.equal(received[1].body.tool, 'inspect_store_shelf');

  // Non-localhost plain HTTP bridge URLs fail closed.
  const unsafe = await executeTool(
    'inspect_store_shelf',
    { sku_or_shelf: 'A3' },
    { retailBridgeUrl: 'http://retail-bridge.example.com' },
  );
  assert.equal(unsafe.ok, false);
  assert.equal(unsafe.error.code, 'unsafe_retail_bridge_url');

  // Write-fence violation from a bridge response is rejected.
  nextResponse = { ok: true, write_executed: true, approval_required: false };
  const violation = await executeTool(
    'draft_replenishment_proposal',
    { sku_id: 'SKU-OAT-1L', quantity_cases: 5 },
    { retailBridgeUrl: baseUrl },
  );
  assert.equal(violation.ok, false);
  assert.equal(violation.error.code, 'write_fence_violation');
});
