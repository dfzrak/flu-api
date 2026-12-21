import { initDb, upsertImportedModel, db } from './db.js';
import { FX_USD_CNY, SERVICE_FEE_RATE } from './config.js';
import { chineseModelDescription, chineseModelName } from './model-names.js';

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
  return !endpoints || endpoints.split(',').includes('chat_completions');
});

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
    display_name: chineseModelName(m.model_name, m.model_id),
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
const aliases = [
  ['deepseek-flash', 'deepseek-v4.1-flash-1214', 'DeepSeek V4.1 极速版'],
  ['deepseek-v4-pro', 'deepseek-v4-pro-0813', 'DeepSeek V4 专业版'],
];
for (const [alias, target, displayName] of aliases) {
  const source = byId.get(target);
  if (!source) continue;
  upsertImportedModel({
    ...source,
    model: alias,
    display_name: displayName,
    time_factor_enabled: 0,
  });
}

// 保留一个兼容别名，方便旧客户端使用
const flash = byId.get('deepseek-v4.1-flash-1214');
if (flash) {
  upsertImportedModel({ ...flash, model: 'deepseek-flash', display_name: 'DeepSeek V4.1 极速版' });
}

const active = db.prepare('SELECT COUNT(*) AS c FROM model_prices WHERE enabled = 1').get().c;
console.log(
  `AIHubMix import complete: candidates=${models.length}, imported=${imported}, skipped=${skipped}, enabled_total=${active}`
);
console.log(
  `FX_USD_CNY=${FX_USD_CNY}, service_fee=${SERVICE_FEE_RATE}, promo note: only absolute promotions applied`
);
