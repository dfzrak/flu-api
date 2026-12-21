import { initDb, upsertImportedModel, db } from './db.js';
import { FX_USD_CNY, SERVICE_FEE_RATE } from './config.js';
import { chineseModelDescription } from './model-names.js';
import { RETENTION_BY_GROUP, KEEP_MODELS, ALIAS_MODELS } from './model-retention.js';
import { modelGroupKey } from './model-groups.js';

initDb();

function promoActive(promotion) {
  if (!promotion || !promotion.off_percent) return false;
  const now = new Date();
  if (promotion.time_type === 'absolute' && promotion.absolute?.start && promotion.absolute?.end) {
    return now >= new Date(promotion.absolute.start) && now <= new Date(promotion.absolute.end);
  }
  // Daily/weekly promotions are conservatively not applied automatically.
  return false;
}

function effectivePrice(value, promotion) {
  // 平台按基础成本定价，限时优惠期间多出来的部分作为利润，优惠结束后仍保持盈利。
  return Number(value) || 0;
}

const response = await fetch('https://aihubmix.com/api/v1/models', {
  headers: { 'User-Agent': 'ai-platform-model-importer/1.0' },
});
if (!response.ok) {
  throw new Error(`AIHubMix models API failed: HTTP ${response.status}`);
}
const payload = await response.json();
const models = (payload.data || []).filter((m) => {
  if (m.retire_stage === 'deprecated') return false;
  if (!String(m.types || '').split(',').includes('llm')) return false;
  const endpoints = String(m.endpoints || '');
  if (endpoints && !endpoints.split(',').includes('chat_completions')) return false;
  return KEEP_MODELS.has(m.model_id);
});

const foundIds = new Set(models.map((m) => m.model_id));
const missing = [...KEEP_MODELS].filter((id) => !foundIds.has(id));
const wrongGroup = [];
for (const m of models) {
  const g = modelGroupKey(m.model_id, m.vendor || '');
  if (RETENTION_BY_GROUP[g] && !RETENTION_BY_GROUP[g].includes(m.model_id)) {
    wrongGroup.push(`${m.model_id} -> ${g}`);
  }
}

let imported = 0;
let skipped = 0;
const byId = new Map();

for (const m of models) {
  if (!m.model_id || !m.pricing) {
    skipped += 1;
    continue;
  }
  const inputUsd = effectivePrice(m.pricing.input, m.promotion);
  const outputUsd = effectivePrice(m.pricing.output, m.promotion);
  const cacheReadUsd = m.pricing.cache_read != null ? effectivePrice(m.pricing.cache_read, m.promotion) : inputUsd;
  if (!Number.isFinite(inputUsd) || !Number.isFinite(outputUsd)) {
    skipped += 1;
    continue;
  }
  const row = {
    model: m.model_id,
    display_name: m.model_name || m.model_id,
    provider: m.vendor || 'AIHubMix',
    input_price: inputUsd * FX_USD_CNY,
    output_price: outputUsd * FX_USD_CNY,
    cache_hit_price: cacheReadUsd * FX_USD_CNY,
    description: chineseModelDescription(m),
    time_factor_enabled: 0,
    service_fee_rate: 0.35,
  };
  upsertImportedModel(row);
  byId.set(m.model_id, row);
  imported += 1;
}

// 平台对外的短别名，映射到 AIHubMix 的最新 DeepSeek 模型
for (const [alias, config] of Object.entries(ALIAS_MODELS)) {
  const source = byId.get(config.target);
  if (!source) continue;
  upsertImportedModel({
    ...source,
    model: alias,
    display_name: config.display_name,
    time_factor_enabled: 0,
  });
}

// 删除已不在保留清单里的旧模型，只留下各系列最新模型
const keepAll = new Set([...KEEP_MODELS, ...Object.keys(ALIAS_MODELS)]);
const existing = db.prepare('SELECT model FROM model_prices').all();
let deleted = 0;
for (const row of existing) {
  if (!keepAll.has(row.model)) {
    db.prepare('DELETE FROM model_prices WHERE model = ?').run(row.model);
    deleted += 1;
  }
}

const active = db.prepare('SELECT COUNT(*) AS c FROM model_prices WHERE enabled = 1').get().c;
console.log(
  `AIHubMix import complete: candidates=${models.length}, imported=${imported}, skipped=${skipped}, deleted_old=${deleted}, enabled_total=${active}`
);
if (missing.length) console.log(`WARNING missing retained models: ${missing.join(', ')}`);
if (wrongGroup.length) console.log(`WARNING retention list group mismatch: ${wrongGroup.join(', ')}`);
console.log(`FX_USD_CNY=${FX_USD_CNY}, service_fee=${SERVICE_FEE_RATE}`);
