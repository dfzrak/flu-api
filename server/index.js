import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { Agent, fetch as fetchUpstream } from 'undici';

// 长任务（长时间推理）可能在几分钟内没有任何 SSE 数据；默认 fetch 的 bodyTimeout 是 5 分钟，
// 会把正常的长任务误判为超时并导致客户端重连。这里显式放宽上游连接的空闲超时。
const longStreamDispatcher = new Agent({
  headersTimeout: 180000,
  bodyTimeout: 900000,
  keepAliveTimeout: 60000,
  keepAliveMaxTimeout: 600000,
});
import {
  initDb,
  db,
  findUserByUsername,
  findUserById,
  createUser,
  createSession,
  getUserBySession,
  deleteSession,
  deleteExpiredSessions,
  getWallet,
  adjustBalance,
  listTransactions,
  listModels,
  getModelByName,
  updateModelPrice,
  listApiKeys,
  createApiKey,
  deleteApiKey,
  findApiKeyByHash,
  listUsage,
  recordUsage,
  listUsers,
  getAdminStats,
  updateUserPassword,
  createPaymentOrder,
  getPaymentOrder,
  updatePaymentOrderPayAmount,
  listPaymentOrders,
  listAdminPaymentOrders,
  submitPaymentOrder,
  confirmPaymentOrder,
  rejectPaymentOrder,
  getSetting,
  setSetting,
  getUserSavings,
  createMessage,
  listMessagesForUser,
  markMessagesRead,
  listAdminConversations,
} from './db.js';
import {
  hashPassword,
  verifyPassword,
  hashApiKey,
  generateApiKey,
  parseCookies,
  setSessionCookie,
  clearSessionCookie,
} from './auth.js';
import {
  PORT,
  ONEAPI_BASE,
  WEB_DIST,
  getOneApiToken,
  ADMIN_PASSWORD,
  SERVICE_FEE_RATE,
  ROOT,
  VMQ_BASE,
  VMQ_NOTIFY_URL,
  PLATFORM_BASE,
  getVmqKey,
  FX_USD_CNY,
  getAihubmixAccessToken,
  AIHUBMIX_ACCESS_TOKEN_FILE,
  getAihubmixKey,
  getTotokensKey,
} from './config.js';
import { MODEL_GROUPS, isKnownGroup, modelBelongsToGroup, modelGroupKey, modelGroupName } from './model-groups.js';

initDb();

// 每个付费模型的毛利保护：目标毛利率 20%，即售价 = 基础成本 / 0.8，每笔至少留 1 分钱毛利。
const MIN_SERVICE_FEE_RATE = 1 / 0.7 - 1;

const app = express();
app.set('trust proxy', 'loopback');
app.disable('x-powered-by');
app.use(express.json({ limit: '4mb' }));

// --- Security middleware: headers, path blocking, rate limits ---
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  if (req.secure) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; font-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
  );
  next();
});

const BLOCKED_PATHS =
  /^\/(?:\.env(?:\.|$)|\.git(?:\/|$)|\.svn(?:\/|$)|wp-admin(?:\/|$)|wp-login\.php|xmlrpc\.php|phpmyadmin(?:\/|$)|vendor\/phpunit|actuator(?:\/|$)|server-status|\.aws(?:\/|$)|\.ssh(?:\/|$)|config\.php|backup(?:\.|$))/i;
app.use((req, res, next) => {
  if (BLOCKED_PATHS.test(req.path)) return res.status(404).type('text/plain').send('Not Found');
  next();
});

const rateBuckets = new Map();
function hitRateLimit(key, windowMs, max) {
  const now = Date.now();
  let bucket = rateBuckets.get(key);
  if (!bucket || now > bucket.reset) {
    bucket = { count: 0, reset: now + windowMs };
    rateBuckets.set(key, bucket);
  }
  bucket.count += 1;
  return bucket.count > max;
}
setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of rateBuckets) {
    if (now > bucket.reset) rateBuckets.delete(key);
  }
  for (const [key, failure] of loginFailures) {
    if (now > failure.reset) loginFailures.delete(key);
  }
}, 60000).unref();

app.use((req, res, next) => {
  const ip = req.ip || req.socket?.remoteAddress || 'unknown';
  const isV1 = req.path.startsWith('/v1');
  const max = isV1 ? 300 : 600;
  if (hitRateLimit(`global:${ip}`, 60000, max)) {
    res.setHeader('Retry-After', '60');
    return res.status(429).json({ success: false, message: '请求过于频繁，请稍后再试' });
  }
  next();
});

const loginFailures = new Map();
function loginKey(req) {
  return `${req.ip || 'unknown'}|${String(req.body?.username || '').toLowerCase()}`;
}

app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (req.path.startsWith('/v1')) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  } else if (origin) {
    const ownOrigin = `${req.protocol}://${req.get('host')}`;
    const allowed =
      origin === ownOrigin || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
    if (allowed) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
    }
  }
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

// 防止跨站请求伪造：浏览器发起的写操作必须来自本站
app.use((req, res, next) => {
  if (!req.path.startsWith('/api') || ['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.headers.origin;
  if (!origin) return next(); // 非浏览器客户端（curl/服务端）不带 Origin
  const ownOrigin = `${req.protocol}://${req.get('host')}`;
  const allowed = origin === ownOrigin || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
  if (!allowed) return sendError(res, 403, '来源校验失败');
  next();
});

function sendError(res, status, message, extra = {}) {
  return res.status(status).json({ success: false, message, ...extra });
}

function publicUser(user) {
  return {
    id: user.id,
    username: user.username,
    role: user.role,
    status: user.status,
    created_at: user.created_at,
  };
}

function sessionAuth(req, res, next) {
  const token = parseCookies(req).platform_session;
  const user = getUserBySession(token);
  if (!user) return sendError(res, 401, '请先登录');
  req.user = user;
  req.sessionToken = token;
  next();
}

function adminAuth(req, res, next) {
  sessionAuth(req, res, () => {
    if (req.user.role !== 'admin') return sendError(res, 403, '需要管理员权限');
    next();
  });
}

function getUserStats(userId) {
  const total = db
    .prepare('SELECT COUNT(*) AS c, COALESCE(SUM(cost), 0) AS cost, COALESCE(SUM(total_tokens), 0) AS tokens FROM usage_logs WHERE user_id = ?')
    .get(userId);
  const today = db
    .prepare('SELECT COUNT(*) AS c, COALESCE(SUM(cost), 0) AS cost FROM usage_logs WHERE user_id = ? AND created_at >= ?')
    .get(userId, Date.now() - 24 * 3600 * 1000);
  return {
    requests: Number(total.c) || 0,
    cost: Number(total.cost) || 0,
    tokens: Number(total.tokens) || 0,
    todayRequests: Number(today.c) || 0,
    todayCost: Number(today.cost) || 0,
  };
}

app.post('/api/auth/register', (req, res) => {
  const ip = req.ip || 'unknown';
  if (hitRateLimit(`register:${ip}`, 3600000, 10)) {
    return sendError(res, 429, '注册过于频繁，请稍后再试');
  }
  const { username, password } = req.body || {};
  const normalizedUsername = String(username || '').trim().toLowerCase();
  if (!/^[a-z0-9_]{3,20}$/.test(normalizedUsername)) {
    return sendError(res, 400, '用户名需为 3-20 位字母、数字或下划线，且不区分大小写');
  }
  if (String(password || '').length < 8 || String(password || '').length > 128) {
    return sendError(res, 400, '密码长度需为 8-128 位');
  }
  if (findUserByUsername(normalizedUsername)) {
    return sendError(res, 409, '用户名已存在');
  }
  try {
    const user = createUser(normalizedUsername, hashPassword(password));
    const token = createSession(user.id);
    setSessionCookie(res, token);
    res.json({ success: true, user: publicUser(user) });
  } catch (error) {
    sendError(res, 500, `注册失败: ${error.message}`);
  }
});

app.post('/api/auth/login', (req, res) => {
  const key = loginKey(req);
  const now = Date.now();
  const failure = loginFailures.get(key);
  if (failure && failure.reset > now && failure.count >= 8) {
    return sendError(res, 429, '登录失败次数过多，请 15 分钟后再试');
  }
  const { username, password } = req.body || {};
  const user = findUserByUsername(String(username || ''));
  if (!user || !verifyPassword(String(password || ''), user.password_hash)) {
    const current = failure && failure.reset > now ? failure : { count: 0, reset: now + 15 * 60 * 1000 };
    current.count += 1;
    loginFailures.set(key, current);
    return sendError(res, 401, '用户名或密码错误');
  }
  if (user.status !== 1) return sendError(res, 403, '账号已被禁用');
  loginFailures.delete(key);
  const token = createSession(user.id);
  setSessionCookie(res, token);
  res.json({ success: true, user: publicUser(user) });
});

app.get('/api/health', (req, res) => {
  try {
    db.prepare('SELECT 1').get();
    res.json({ success: true, status: 'ok', time: Date.now() });
  } catch (error) {
    res.status(503).json({ success: false, status: 'degraded', message: error.message });
  }
});

app.post('/api/auth/logout', (req, res) => {
  const token = parseCookies(req).platform_session;
  deleteSession(token);
  clearSessionCookie(res);
  res.json({ success: true });
});

app.post('/api/auth/change-password', sessionAuth, (req, res) => {
  const { oldPassword, newPassword } = req.body || {};
  if (!verifyPassword(String(oldPassword || ''), req.user.password_hash)) {
    return sendError(res, 400, '当前密码不正确');
  }
  if (String(newPassword || '').length < 8 || String(newPassword || '').length > 128) {
    return sendError(res, 400, '新密码长度需为 8-128 位');
  }
  updateUserPassword(req.user.id, hashPassword(String(newPassword)));
  res.json({ success: true });
});

app.get('/api/me', sessionAuth, (req, res) => {
  const wallet = getWallet(req.user.id);
  res.json({
    success: true,
    user: publicUser(req.user),
    wallet: { balance: Number(wallet.balance) },
    stats: getUserStats(req.user.id),
  });
});

function withModelGroups(models) {
  return models.map((m) => {
    const groupKey = modelGroupKey(m.model, m.provider);
    const fee = Math.max(
      MIN_SERVICE_FEE_RATE,
      m.service_fee_rate != null ? Number(m.service_fee_rate) : SERVICE_FEE_RATE
    );
    const round2 = (v) => Math.round(Number(v) * 1e6) / 1e6;
    // 线路倍率按模型配置的真实值展示（没有配置的模型不显示倍率标签）。
    const displayMultiplier =
      m.group_multiplier == null || m.group_multiplier === ''
        ? null
        : round2(Number(m.group_multiplier));
    return {
      id: m.id,
      model: m.model,
      display_name: m.display_name,
      provider: m.provider,
      description: m.description,
      enabled: m.enabled,
      group_key: groupKey,
      group_name: modelGroupName(groupKey),
      display_multiplier: displayMultiplier,
      sell_input_price: round2(Number(m.input_price) * (1 + fee)),
      sell_output_price: round2(Number(m.output_price) * (1 + fee)),
      sell_cache_hit_price: round2(Number(m.cache_hit_price) * (1 + fee)),
    };
  });
}

app.get('/api/me/savings', sessionAuth, (req, res) => {
  const savings = getUserSavings(req.user.id);
  res.json({
    success: true,
    savings: {
      recharged: savings.recharged,
      spent: savings.spent,
      requests: savings.requests,
      balance: savings.balance,
    },
  });
});

app.get('/api/models', (req, res) => {
  res.json({ success: true, models: withModelGroups(listModels(true)), groups: MODEL_GROUPS });
});

app.get('/api/wallet', sessionAuth, (req, res) => {
  const wallet = getWallet(req.user.id);
  res.json({
    success: true,
    balance: Number(wallet.balance),
    transactions: listTransactions(req.user.id),
  });
});

const PAYMENT_DIR = path.join(ROOT, 'payment');

function md5(value) {
  return crypto.createHash('md5').update(String(value)).digest('hex');
}

async function createVmqOrder(order, method) {
  const key = getVmqKey();
  if (!key) throw new Error('未配置 V免签通讯密钥');
  const payId = `p${order.id}-${Date.now()}`;
  const param = 'platform';
  const type = method === 'wechat' ? 1 : 2;
  const price = Number(order.amount).toFixed(2);
  const sign = md5(payId + param + type + price + key);
  const url = new URL(`${VMQ_BASE}/createOrder`);
  url.searchParams.set('payId', payId);
  url.searchParams.set('param', param);
  url.searchParams.set('type', String(type));
  url.searchParams.set('price', price);
  url.searchParams.set('notifyUrl', VMQ_NOTIFY_URL);
  url.searchParams.set('returnUrl', PLATFORM_BASE);
  url.searchParams.set('sign', sign);
  url.searchParams.set('isHtml', '0');
  const resp = await fetch(url, { method: 'GET' });
  const data = await resp.json();
  if (!data || data.code !== 1 || !data.data) {
    throw new Error(data?.msg || 'V免签创建订单失败');
  }
  return data.data;
}

app.get('/api/payment/qr/:method', sessionAuth, (req, res) => {
  const method = String(req.params.method || '');
  const files = { alipay: 'alipay.jpg', wechat: 'wechat.jpg' };
  const file = files[method];
  if (!file) return sendError(res, 404, '收款码不存在');
  return res.sendFile(path.join(PAYMENT_DIR, file));
});

app.get('/api/payment/orders', sessionAuth, (req, res) => {
  res.json({ success: true, orders: listPaymentOrders(req.user.id) });
});

app.post('/api/payment/orders', sessionAuth, async (req, res) => {
  const amount = Number(req.body?.amount);
  const method = String(req.body?.method || '');
  if (!['alipay', 'wechat'].includes(method)) {
    return sendError(res, 400, '请选择支付宝或微信');
  }
  if (!Number.isFinite(amount) || amount < 1 || amount > 10000) {
    return sendError(res, 400, '充值金额需在 1-10000 元之间');
  }
  const credits = Math.round(amount * 100);
  let order = createPaymentOrder(req.user.id, Math.round(amount * 100) / 100, credits, method);
  let auto = false;
  let autoError = '';
  try {
    const vmqOrder = await createVmqOrder(order, method);
    order = updatePaymentOrderPayAmount(order.id, Number(vmqOrder.reallyPrice));
    auto = true;
  } catch (error) {
    autoError = error.message;
    console.error('[vmq] create order failed:', error.message);
  }
  res.json({
    success: true,
    order,
    auto,
    autoError,
    qr_url: `/api/payment/qr/${method}?order=${order.id}`,
    instructions: auto
      ? `请使用${method === 'alipay' ? '支付宝' : '微信'}扫码，按识别金额 ${order.pay_amount} 元支付，到账金额也是 ¥${(Number(order.pay_amount) || 0).toFixed(2)}。`
      : `请使用${method === 'alipay' ? '支付宝' : '微信'}扫码支付 ${order.amount} 元。自动监听暂不可用，请付款后提交凭证由管理员确认。`,
  });
});

app.get('/api/payment/vmq-notify', (req, res) => {
  const { payId, param = '', type, price, reallyPrice, sign } = req.query;
  const key = getVmqKey();
  const expected = md5(`${payId}${param}${type}${price}${reallyPrice}${key}`);
  if (!key || String(sign) !== expected) {
    console.error('[vmq] callback signature mismatch', { payId, type, price, reallyPrice });
    return res.status(400).type('text/plain').send('fail');
  }
  const orderId = Number(String(payId).split('-')[0].replace(/^p/, ''));
  const order = getPaymentOrder(orderId);
  if (!order) {
    console.error('[vmq] callback order not found:', payId);
    return res.status(404).type('text/plain').send('fail');
  }
  if (order.status === 'paid') {
    return res.type('text/plain').send('success');
  }
  try {
    confirmPaymentOrder(orderId, null);
    console.log(`[vmq] order #${orderId} auto paid, credits=${order.credits}`);
    return res.type('text/plain').send('success');
  } catch (error) {
    console.error('[vmq] confirm failed:', error.message);
    return res.status(500).type('text/plain').send('fail');
  }
});

app.post('/api/payment/orders/:id/submit', sessionAuth, (req, res) => {
  try {
    const order = submitPaymentOrder(req.user.id, req.params.id, String(req.body?.payerNote || ''));
    res.json({ success: true, order });
  } catch (error) {
    sendError(res, 400, error.message);
  }
});

app.get('/api/admin/payment/orders', adminAuth, (req, res) => {
  res.json({ success: true, orders: listAdminPaymentOrders() });
});

app.post('/api/admin/payment/orders/:id/confirm', adminAuth, (req, res) => {
  try {
    const result = confirmPaymentOrder(req.params.id, req.user.id);
    res.json({ success: true, ...result });
  } catch (error) {
    sendError(res, 400, error.message);
  }
});

app.post('/api/admin/payment/orders/:id/reject', adminAuth, (req, res) => {
  try {
    const order = rejectPaymentOrder(req.params.id, req.user.id, String(req.body?.reason || ''));
    res.json({ success: true, order });
  } catch (error) {
    sendError(res, 400, error.message);
  }
});

app.get('/api/keys', sessionAuth, (req, res) => {
  res.json({ success: true, keys: listApiKeys(req.user.id) });
});

app.post('/api/keys', sessionAuth, (req, res) => {
  const { name, quota, models, modelGroup, group } = req.body || {};
  const keyName = String(name || 'default').trim().slice(0, 30) || 'default';
  const groupKey = String(modelGroup ?? group ?? '').trim();
  if (!isKnownGroup(groupKey)) {
    return sendError(res, 400, '未知的模型分组');
  }
  const key = generateApiKey();
  const keyHash = hashApiKey(key);
  const keyPrefix = key.slice(0, 12);
  const allowedModels = Array.isArray(models) ? models.join(',') : String(models || '');
  const id = createApiKey(
    req.user.id,
    keyName,
    Number(quota) || 0,
    allowedModels,
    keyHash,
    keyPrefix,
    groupKey
  );
  res.json({
    success: true,
    key: { id, name: keyName, key, key_prefix: keyPrefix, model_group: groupKey },
  });
});

app.delete('/api/keys/:id', sessionAuth, (req, res) => {
  const ok = deleteApiKey(req.user.id, req.params.id);
  if (!ok) return sendError(res, 404, 'Key 不存在');
  res.json({ success: true });
});

app.get('/api/usage', sessionAuth, (req, res) => {
  const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 100));
  res.json({ success: true, logs: listUsage(req.user.id, limit) });
});

function getTimeFactor(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Shanghai',
    weekday: 'short',
    hour: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const weekday = parts.find((p) => p.type === 'weekday')?.value || '';
  const hour = Number(parts.find((p) => p.type === 'hour')?.value || 0);
  const isWeekday = !['Sat', 'Sun'].includes(weekday);
  const isPeak = isWeekday && ((hour >= 9 && hour < 12) || (hour >= 14 && hour < 18));
  return isPeak ? 4 / 3 : 2 / 3;
}

function calcBilling(model, usage, promptFallback, completionFallback) {
  const promptTokens = Number(usage?.prompt_tokens) || Number(promptFallback) || 0;
  const completionTokens = Number(usage?.completion_tokens) || Number(completionFallback) || 0;
  const cacheHit =
    Number(usage?.prompt_cache_hit_tokens) ||
    Number(usage?.prompt_tokens_details?.cached_tokens) ||
    0;
  const cacheMiss =
    Number(usage?.prompt_cache_miss_tokens) || Math.max(0, promptTokens - cacheHit);
  const factor = Number(model.time_factor_enabled) === 0 ? 1 : getTimeFactor();
  const inputPrice = Number(model.input_price) || 0;
  const outputPrice = Number(model.output_price) || 0;
  const cacheHitPrice = Number(model.cache_hit_price) || 0;

  const providerCny =
    ((cacheHit / 1000000) * cacheHitPrice +
      (cacheMiss / 1000000) * inputPrice +
      (completionTokens / 1000000) * outputPrice) *
    factor;
  const feeRate = Math.max(
    MIN_SERVICE_FEE_RATE,
    model.service_fee_rate != null ? Number(model.service_fee_rate) : SERVICE_FEE_RATE
  );
  const chargedCny = providerCny * (1 + feeRate);
  const providerCost = Math.max(0, Math.ceil(providerCny * 100));
  const cost = Math.max(1, Math.ceil(chargedCny * 100), providerCost + (providerCny > 0 ? 1 : 0));

  return {
    cost,
    providerCost,
    providerCny,
    chargedCny,
    promptTokens,
    completionTokens,
    cacheHit,
    cacheMiss,
    factor,
  };
}

function estimateTokens(text) {
  return Math.max(1, Math.ceil(String(text || '').length / 4));
}

function extractTextFromMessages(messages) {
  if (!Array.isArray(messages)) return '';
  return messages
    .map((m) => {
      if (typeof m?.content === 'string') return m.content;
      if (Array.isArray(m?.content)) return m.content.map((c) => c?.text || '').join('');
      return '';
    })
    .join('\n');
}

// 发请求前按最坏情况预估一次调用的最高扣费，余额不够直接拒绝，避免扣成负数。
function estimateRequestMaxCostCents(model, body, promptText) {
  const promptTokens = estimateTokens(promptText);
  const requestedMax = Number(
    body?.max_output_tokens ?? body?.max_tokens ?? body?.max_completion_tokens
  );
  const maxOutputTokens = Math.min(
    Math.max(Number.isFinite(requestedMax) && requestedMax > 0 ? requestedMax : 2048, 256),
    65536
  );
  const factor = Number(model.time_factor_enabled) === 0 ? 1 : getTimeFactor();
  const inputPrice = Number(model.input_price) || 0;
  const outputPrice = Number(model.output_price) || 0;
  const providerCny =
    ((promptTokens / 1000000) * inputPrice + (maxOutputTokens / 1000000) * outputPrice) * factor;
  const feeRate = Math.max(
    MIN_SERVICE_FEE_RATE,
    model.service_fee_rate != null ? Number(model.service_fee_rate) : SERVICE_FEE_RATE
  );
  return Math.max(1, Math.ceil(providerCny * (1 + feeRate) * 100));
}

async function handleChat(req, res, context) {
  const body = req.body || {};
  const modelName = String(body.model || '');
  const model = getModelByName(modelName);
  if (!model || !model.enabled) return sendError(res, 400, `模型不可用: ${modelName}`);

  if (context.allowedModels && !context.allowedModels.split(',').includes(modelName)) {
    return sendError(res, 403, '当前 API Key 不允许使用该模型');
  }
  if (context.modelGroup && !modelBelongsToGroup(model, context.modelGroup)) {
    return sendError(
      res,
      403,
      `当前 API Key 仅允许使用「${modelGroupName(context.modelGroup)}」中的模型`
    );
  }
  const wallet = getWallet(context.userId);
  if (Number(wallet.real_balance || 0) <= 0) return sendError(res, 402, '余额不足，请先充值');
  const promptText = extractTextFromMessages(body.messages);
  const requiredCents = estimateRequestMaxCostCents(model, body, promptText);
  if (Number(wallet.real_balance || 0) < requiredCents) {
    return sendError(
      res,
      402,
      `余额不足，本次请求预计最高需要 ¥${(requiredCents / 100).toFixed(2)}，请先充值`
    );
  }

  const oneApiToken = getOneApiToken();
  if (!oneApiToken) return sendError(res, 500, '未找到模型网关令牌，请检查 API_TOKEN.txt');

  const upstreamBody = { ...body, model: modelName };
  let upstream;
  try {
    upstream = await fetchUpstream(`${ONEAPI_BASE}/v1/chat/completions`, {
      method: 'POST',
      dispatcher: longStreamDispatcher,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${oneApiToken}`,
      },
      body: JSON.stringify(upstreamBody),
    });
  } catch (error) {
    return sendError(res, 502, `无法连接 One API: ${error.message}`);
  }

  if (!upstream.ok) {
    const text = await upstream.text().catch(() => '');
    return res.status(upstream.status).json({
      success: false,
      message: '模型调用失败',
      upstream: text.slice(0, 2000),
    });
  }

  const contentType = upstream.headers.get('content-type') || 'application/json';

  if (body.stream) {
    res.status(200);
    res.setHeader('Content-Type', contentType || 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.setHeader('X-Platform-Model', modelName);
    res.flushHeaders();

    let sseBuffer = '';
    let streamText = '';
    let usage = null;
    try {
      for await (const chunk of upstream.body) {
        const buf = Buffer.from(chunk);
        res.write(buf);
        sseBuffer += buf.toString('utf8');
        let idx;
        while ((idx = sseBuffer.indexOf('\n')) !== -1) {
          const line = sseBuffer.slice(0, idx).trim();
          sseBuffer = sseBuffer.slice(idx + 1);
          if (!line.startsWith('data:')) continue;
          const data = line.slice(5).trim();
          if (!data || data === '[DONE]') continue;
          try {
            const obj = JSON.parse(data);
            if (obj.usage) usage = obj.usage;
            const delta = obj.choices?.[0]?.delta?.content;
            if (typeof delta === 'string') streamText += delta;
          } catch {
            // ignore non-JSON SSE frames
          }
        }
      }
      res.end();
    } catch (error) {
      try {
        res.write(`data: ${JSON.stringify({ error: { message: error.message } })}\n\n`);
        res.end();
      } catch {
        // ignore
      }
    }

    const billing = calcBilling(
      model,
      usage,
      estimateTokens(extractTextFromMessages(body.messages)),
      estimateTokens(streamText)
    );
    try {
      recordUsage({
        userId: context.userId,
        apiKeyId: context.apiKeyId || null,
        model: modelName,
        promptTokens: billing.promptTokens,
        completionTokens: billing.completionTokens,
        cost: billing.cost,
        providerCost: billing.providerCost,
      });
    } catch (error) {
      console.error('[billing] stream billing failed:', error);
    }
    return;
  }

  let data;
  try {
    data = await upstream.json();
  } catch (error) {
    return sendError(res, 502, `模型服务返回非 JSON: ${error.message}`);
  }

  const usage = data.usage || {};
  const billing = calcBilling(
    model,
    usage,
    estimateTokens(extractTextFromMessages(body.messages)),
    estimateTokens(data.choices?.[0]?.message?.content)
  );
  try {
    recordUsage({
      userId: context.userId,
      apiKeyId: context.apiKeyId || null,
      model: modelName,
      promptTokens: billing.promptTokens,
      completionTokens: billing.completionTokens,
      cost: billing.cost,
      providerCost: billing.providerCost,
    });
  } catch (error) {
    console.error('[billing] billing failed:', error);
  }

  res.setHeader('X-Platform-Model', modelName);
  res.setHeader('X-Platform-Cost-Credits', String(billing.cost));
  res.setHeader('X-Platform-Provider-Cost-Credits', String(billing.providerCost));
  res.setHeader('X-Platform-Time-Factor', String(billing.factor));
  res.json(data);
}

app.post('/api/playground/chat', sessionAuth, async (req, res) => {
  try {
    await handleChat(req, res, { userId: req.user.id, apiKeyId: null, allowedModels: '' });
  } catch (error) {
    console.error('[playground] error:', error);
    if (!res.headersSent) sendError(res, 500, error.message);
  }
});

function apiKeyAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const key = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!key) return sendError(res, 401, '缺少 API Key');
  const row = findApiKeyByHash(hashApiKey(key));
  if (!row) return sendError(res, 401, 'API Key 无效');
  if (row.status !== 1) return sendError(res, 403, 'API Key 已禁用');
  if (row.user_status !== 1) return sendError(res, 403, '用户已被禁用');
  if (row.quota > 0 && row.used_quota >= row.quota) return sendError(res, 402, 'API Key 额度已用完');
  // 余额为 0 也允许拉取模型列表，方便新用户先配置再充值。
  const isModelList = req.method === 'GET' && req.path === '/v1/models';
  if (!isModelList && Number(row.real_balance || 0) <= 0) return sendError(res, 402, '账户余额不足');
  req.apiKey = row;
  req.user = { id: row.user_id, role: row.user_role };
  next();
}

app.post('/v1/chat/completions', apiKeyAuth, async (req, res) => {
  try {
    await handleChat(req, res, {
      userId: req.apiKey.user_id,
      apiKeyId: req.apiKey.id,
      allowedModels: req.apiKey.allowed_models || '',
      modelGroup: req.apiKey.model_group || '',
    });
  } catch (error) {
    console.error('[v1] error:', error);
    if (!res.headersSent) sendError(res, 500, error.message);
  }
});

function logResponsesError(entry) {
  try {
    fs.appendFileSync(
      path.join(ROOT, 'server', 'data', 'responses-errors.log'),
      `${new Date().toISOString()} ${JSON.stringify(entry)}\n`
    );
  } catch {
    // ignore logging failures
  }
}

app.post('/v1/responses', apiKeyAuth, async (req, res) => {
  try {
    const body = req.body || {};
    const modelName = String(body.model || '');
    const model = getModelByName(modelName);
    if (!model || !model.enabled) return sendError(res, 400, `模型不可用: ${modelName}`);
    const allowedModels = req.apiKey.allowed_models || '';
    if (allowedModels && !allowedModels.split(',').includes(modelName)) {
      return sendError(res, 403, '当前 API Key 不允许使用该模型');
    }
    if (req.apiKey.model_group && !modelBelongsToGroup(model, req.apiKey.model_group)) {
      return sendError(res, 403, `当前 API Key 仅允许使用「${modelGroupName(req.apiKey.model_group)}」中的模型`);
    }
    const wallet = getWallet(req.apiKey.user_id);
    if (Number(wallet.real_balance || 0) <= 0) return sendError(res, 402, '余额不足，请先充值');
    const promptText = JSON.stringify(body.input ?? body.instructions ?? '');
    const requiredCents = estimateRequestMaxCostCents(model, body, promptText);
    if (Number(wallet.real_balance || 0) < requiredCents) {
      return sendError(
        res,
        402,
        `余额不足，本次请求预计最高需要 ¥${(requiredCents / 100).toFixed(2)}，请先充值`
      );
    }
    const providerKeyMap = { anthropic: 'claude', openai: 'gpt', google: 'gemini', xai: 'grok' };
    const lineKey = providerKeyMap[String(model.provider || '').toLowerCase()] || '';
    if (!lineKey) {
      return sendError(res, 400, '该模型暂不支持 Responses 接口，请使用 /v1/chat/completions');
    }
    const key = getTotokensKey(lineKey);
    if (!key) return sendError(res, 500, '该线路暂未配置密钥');

    const upstreamBody = { ...body, model: modelName };
    let upstream;
    let lastError;
    for (const base of ['https://totokens.cc']) {
      try {
        upstream = await fetchUpstream(`${base}/v1/responses`, {
          method: 'POST',
          dispatcher: longStreamDispatcher,
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${key}`,
          },
          body: JSON.stringify(upstreamBody),
        });
        break;
      } catch (error) {
        lastError = error;
      }
    }
    if (!upstream) {
      logResponsesError({ type: 'connect', model: modelName, error: lastError?.message || 'unknown' });
      return sendError(res, 502, `无法连接 AIHubMix: ${lastError?.message || 'unknown'}`);
    }
    if (!upstream.ok) {
      const text = await upstream.text().catch(() => '');
      logResponsesError({ type: 'upstream', model: modelName, status: upstream.status, body: text.slice(0, 500) });
      return res.status(upstream.status).json({
        success: false,
        message: '模型服务响应调用失败',
        upstream: text.slice(0, 2000),
      });
    }

    const inputText = JSON.stringify(body.input ?? body.instructions ?? '');
    const contentType = upstream.headers.get('content-type') || 'application/json';

    if (body.stream) {
      res.status(200);
      res.setHeader('Content-Type', contentType || 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.setHeader('X-Platform-Model', modelName);
      res.flushHeaders();

      let sseBuffer = '';
      let usage = null;
      let outputText = '';
      try {
        for await (const chunk of upstream.body) {
          const buf = Buffer.from(chunk);
          res.write(buf);
          sseBuffer += buf.toString('utf8');
          let idx;
          while ((idx = sseBuffer.indexOf('\n')) !== -1) {
            const line = sseBuffer.slice(0, idx).trim();
            sseBuffer = sseBuffer.slice(idx + 1);
            if (!line.startsWith('data:')) continue;
            const data = line.slice(5).trim();
            if (!data || data === '[DONE]') continue;
            try {
              const obj = JSON.parse(data);
              if (obj.type === 'response.completed' && obj.response?.usage) {
                usage = obj.response.usage;
              }
              if (obj.type === 'response.output_text.delta' && typeof obj.delta === 'string') {
                outputText += obj.delta;
              }
              if (obj.type === 'response.output_text.done' && typeof obj.text === 'string') {
                outputText = obj.text;
              }
            } catch {
              // ignore non-JSON SSE frames
            }
          }
        }
        res.end();
      } catch (error) {
        logResponsesError({ type: 'stream', model: modelName, error: error.message });
        try {
          res.write(`data: ${JSON.stringify({ type: 'error', error: { message: error.message } })}\n\n`);
          res.end();
        } catch {}
      }

      const mappedUsage = usage
        ? {
            prompt_tokens: Number(usage.input_tokens) || 0,
            completion_tokens: Number(usage.output_tokens) || 0,
            prompt_tokens_details: { cached_tokens: Number(usage.input_tokens_details?.cached_tokens) || 0 },
          }
        : null;
      const billing = calcBilling(model, mappedUsage, estimateTokens(inputText), estimateTokens(outputText));
      try {
        recordUsage({
          userId: req.apiKey.user_id,
          apiKeyId: req.apiKey.id,
          model: modelName,
          promptTokens: billing.promptTokens,
          completionTokens: billing.completionTokens,
          cost: billing.cost,
          providerCost: billing.providerCost,
        });
      } catch (error) {
        console.error('[responses] billing failed:', error);
      }
      return;
    }

    const data = await upstream.json();
    const usage = data.usage || {};
    const mappedUsage = {
      prompt_tokens: Number(usage.input_tokens) || 0,
      completion_tokens: Number(usage.output_tokens) || 0,
      prompt_tokens_details: { cached_tokens: Number(usage.input_tokens_details?.cached_tokens) || 0 },
    };
    const billing = calcBilling(model, mappedUsage, estimateTokens(inputText), estimateTokens(JSON.stringify(data.output || '')));
    try {
      recordUsage({
        userId: req.apiKey.user_id,
        apiKeyId: req.apiKey.id,
        model: modelName,
        promptTokens: billing.promptTokens,
        completionTokens: billing.completionTokens,
        cost: billing.cost,
        providerCost: billing.providerCost,
      });
    } catch (error) {
      console.error('[responses] billing failed:', error);
    }
    res.setHeader('X-Platform-Model', modelName);
    res.setHeader('X-Platform-Cost-Credits', String(billing.cost));
    res.setHeader('X-Platform-Provider-Cost-Credits', String(billing.providerCost));
    res.json(data);
  } catch (error) {
    console.error('[responses] error:', error);
    logResponsesError({ type: 'exception', error: error.message });
    if (!res.headersSent) sendError(res, 500, error.message);
  }
});

app.get('/v1/models', apiKeyAuth, (req, res) => {
  const models = listModels(true)
    .filter((m) => !req.apiKey.allowed_models || req.apiKey.allowed_models.split(',').includes(m.model))
    .filter((m) => !req.apiKey.model_group || modelBelongsToGroup(m, req.apiKey.model_group))
    .map((m) => ({ id: m.model, object: 'model', created: 0, owned_by: m.provider }));
  res.json({ object: 'list', data: models });
});

app.get('/api/messages', sessionAuth, (req, res) => {
  if (req.user.role === 'admin') {
    return res.json({ success: true, conversations: listAdminConversations() });
  }
  markMessagesRead(req.user.id, 'user');
  res.json({ success: true, messages: listMessagesForUser(req.user.id) });
});

app.post('/api/messages', sessionAuth, (req, res) => {
  const body = String(req.body?.body || '').trim();
  if (!body) return sendError(res, 400, '消息不能为空');
  if (body.length > 2000) return sendError(res, 400, '消息不能超过 2000 字');
  if (req.user.role === 'admin') {
    const userId = Number(req.body?.userId);
    if (!userId) return sendError(res, 400, '请选择用户');
    return res.json({ success: true, message: createMessage(userId, 'admin', req.user.id, body) });
  }
  res.json({ success: true, message: createMessage(req.user.id, 'user', req.user.id, body) });
});

app.get('/api/admin/messages', adminAuth, (req, res) => {
  res.json({ success: true, conversations: listAdminConversations() });
});

app.get('/api/admin/messages/:userId', adminAuth, (req, res) => {
  const userId = Number(req.params.userId);
  markMessagesRead(userId, 'admin');
  res.json({ success: true, messages: listMessagesForUser(userId) });
});

app.post('/api/admin/messages/:userId', adminAuth, (req, res) => {
  const userId = Number(req.params.userId);
  const body = String(req.body?.body || '').trim();
  if (!body) return sendError(res, 400, '消息不能为空');
  if (body.length > 2000) return sendError(res, 400, '消息不能超过 2000 字');
  res.json({ success: true, message: createMessage(userId, 'admin', req.user.id, body) });
});

app.get('/api/admin/users', adminAuth, (req, res) => {
  res.json({ success: true, users: listUsers() });
});

app.post('/api/admin/users/:id/balance', adminAuth, (req, res) => {
  const amount = Number(req.body?.amount);
  if (!Number.isFinite(amount) || amount === 0) return sendError(res, 400, '金额不能为 0');
  try {
    const balance = adjustBalance(Number(req.params.id), Math.round(amount), 'admin', String(req.body?.note || '管理员调整'));
    res.json({ success: true, balance });
  } catch (error) {
    sendError(res, 400, error.message);
  }
});

let upstreamBalanceCache = { at: 0, payload: null };

async function fetchAihubmixAccountBalance() {
  const token = getAihubmixAccessToken();
  if (!token) {
    return {
      success: false,
      configured: false,
      message: '未配置 AIHubMix 管理密钥，请在 console.aihubmix.com/setting 生成管理密钥（fd 开头）后粘贴',
    };
  }
  if (/^sk-/i.test(token)) {
    return {
      success: false,
      configured: true,
      message: '当前保存的是模型 API Key（sk- 开头），不能查询余额；请到 console.aihubmix.com/setting 生成管理密钥（fd 开头）',
    };
  }
  let lastError = '';
  for (const authorization of [token, `Bearer ${token}`]) {
    try {
      const resp = await fetch('https://aihubmix.com/api/user/self', {
        headers: { Authorization: authorization, 'Content-Type': 'application/json' },
      });
      const data = await resp.json();
      if (!resp.ok || !data?.success) {
        lastError = data?.message || `AIHubMix 返回 ${resp.status}`;
        continue;
      }
      const quota = Number(data.data?.quota) || 0;
      const usedQuota = Number(data.data?.used_quota) || 0;
      const usd = quota / 500000;
      return {
        success: true,
        configured: true,
        quota,
        used_quota: usedQuota,
        usd,
        cny: usd * FX_USD_CNY,
        fx: FX_USD_CNY,
        username: data.data?.username || '',
        fetched_at: Date.now(),
      };
    } catch (error) {
      lastError = error.message;
    }
  }
  throw new Error(lastError || '查询 AIHubMix 余额失败');
}

app.post('/api/admin/upstream/token', adminAuth, (req, res) => {
  const token = String(req.body?.token || '').trim();
  if (!token) return sendError(res, 400, '请输入 AIHubMix 管理密钥');
  if (/^sk-/i.test(token)) {
    return sendError(
      res,
      400,
      '这是模型 API Key（sk- 开头），不能查询余额；请到 console.aihubmix.com/setting 生成管理密钥（fd 开头）'
    );
  }
  try {
    fs.mkdirSync(path.dirname(AIHUBMIX_ACCESS_TOKEN_FILE), { recursive: true });
    fs.writeFileSync(AIHUBMIX_ACCESS_TOKEN_FILE, token, 'utf8');
    upstreamBalanceCache = { at: 0, payload: null };
    res.json({ success: true, message: '访问令牌已保存' });
  } catch (error) {
    sendError(res, 500, `保存失败: ${error.message}`);
  }
});

async function fetchAihubmixUsageUsd() {
  const key = getAihubmixKey();
  if (!key) throw new Error('未配置 AIHubMix 模型 API Key');
  let lastError;
  // 国内服务器可能访问不了主域名，自动切到 AIHubMix 备用域名。
  for (const base of ['https://aihubmix.com', 'https://api.inferera.com']) {
    try {
      const resp = await fetch(`${base}/dashboard/billing/usage`, {
        headers: { authorization: `Bearer ${key}` },
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.message || `AIHubMix usage 返回 ${resp.status}`);
      return Number(data.total_usage) || 0;
    } catch (error) {
      lastError = error;
    }
  }
  throw new Error(lastError?.message || '查询 AIHubMix 用量失败');
}

async function fetchTrackedUpstreamBalance() {
  const usedUsd = await fetchAihubmixUsageUsd();
  const paidRow = db
    .prepare("SELECT COALESCE(SUM(credits), 0) AS total FROM payment_orders WHERE status = 'paid'")
    .get();
  const paidCny = (Number(paidRow.total) || 0) / 100;
  const upstreamBudgetCny = paidCny / 1.25;
  const usedCny = usedUsd * FX_USD_CNY;
  const remainingCny = upstreamBudgetCny - usedCny;
  return {
    success: true,
    mode: 'budget',
    configured: true,
    hasBalance: true,
    paid_cny: paidCny,
    budget_cny: upstreamBudgetCny,
    topup_usd: upstreamBudgetCny / FX_USD_CNY,
    used_usd: usedUsd,
    used_cny: usedCny,
    usd: remainingCny / FX_USD_CNY,
    cny: remainingCny,
    fx: FX_USD_CNY,
    fetched_at: Date.now(),
    message: '根据平台已收款和 AIHubMix 实际用量自动计算服务成本预算',
  };
}

app.post('/api/admin/upstream/topup', adminAuth, (req, res) => {
  const usd = Number(req.body?.usd);
  if (!Number.isFinite(usd) || usd < 0 || usd > 1000000) {
    return sendError(res, 400, '请输入正确的累计充值金额（美元）');
  }
  try {
    setSetting('aihubmix_topup_usd', String(usd));
    upstreamBalanceCache = { at: 0, payload: null };
    res.json({ success: true, topup_usd: usd });
  } catch (error) {
    sendError(res, 500, `保存失败: ${error.message}`);
  }
});

app.get('/api/admin/upstream/balance', adminAuth, async (req, res) => {
  const now = Date.now();
  if (req.query.refresh !== '1' && upstreamBalanceCache.payload && now - upstreamBalanceCache.at < 15000) {
    return res.json(upstreamBalanceCache.payload);
  }
  let manageError = '';
  const token = getAihubmixAccessToken();
  if (token && !/^sk-/i.test(token)) {
    try {
      const payload = await fetchAihubmixAccountBalance();
      if (payload.success) {
        const result = { ...payload, mode: 'manage', hasBalance: true };
        upstreamBalanceCache = { at: now, payload: result };
        return res.json(result);
      }
      manageError = payload.message || '';
    } catch (error) {
      manageError = error.message;
    }
  }
  try {
    const payload = await fetchTrackedUpstreamBalance();
    if (manageError) payload.manage_error = manageError;
    upstreamBalanceCache = { at: now, payload };
    res.json(payload);
  } catch (error) {
    res.status(502).json({
      success: false,
      configured: Boolean(token),
      message: manageError || error.message || '查询 AIHubMix 余额失败',
    });
  }
});

app.get('/api/admin/stats', adminAuth, (req, res) => {
  res.json({
    success: true,
    stats: getAdminStats(),
    models: listModels(true),
  });
});

app.put('/api/admin/models/:id', adminAuth, (req, res) => {
  const { input_price, output_price, cache_hit_price, enabled } = req.body || {};
  const model = updateModelPrice(
    req.params.id,
    input_price,
    output_price,
    enabled !== false,
    cache_hit_price
  );
  res.json({ success: true, model });
});

app.get('/robots.txt', (req, res) => {
  const origin = `${req.protocol}://${req.get('host')}`;
  res
    .type('text/plain')
    .send(`User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /v1/\nDisallow: /admin\nSitemap: ${origin}/sitemap.xml\n`);
});

app.get('/sitemap.xml', (req, res) => {
  const origin = `${req.protocol}://${req.get('host')}`;
  const lastmod = new Date().toISOString().slice(0, 10);
  res.type('application/xml').send(
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
      `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
      `  <url><loc>${origin}/</loc><lastmod>${lastmod}</lastmod><changefreq>weekly</changefreq><priority>1.0</priority></url>\n` +
      `</urlset>\n`
  );
});

app.get('/:file', (req, res, next) => {
  const keyPath = path.join(ROOT, 'indexnow.key');
  if (!fs.existsSync(keyPath)) return next();
  const key = fs.readFileSync(keyPath, 'utf8').trim();
  if (req.params.file !== `${key}.txt`) return next();
  return res.type('text/plain').send(key);
});

app.get('/ai-setup.md', (req, res) => {
  try {
    const origin = (PLATFORM_BASE || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
    const md = fs
      .readFileSync(path.join(ROOT, 'server', 'ai-setup.md'), 'utf8')
      .replaceAll('{{BASE_URL}}', origin);
    res.type('text/markdown; charset=utf-8').set('Cache-Control', 'no-store').send(md);
  } catch (error) {
    res.status(500).type('text/plain').send(`AI setup guide unavailable: ${error.message}`);
  }
});

if (fs.existsSync(WEB_DIST)) {
  app.use(express.static(WEB_DIST));
  app.use((req, res, next) => {
    if (req.method !== 'GET') return next();
    if (req.path.startsWith('/api') || req.path.startsWith('/v1')) return next();
    return res.sendFile(path.join(WEB_DIST, 'index.html'));
  });
}

app.use((err, req, res, next) => {
  console.error('[server] unhandled error:', err);
  if (res.headersSent) return next(err);
  res.status(500).json({ success: false, message: '服务器内部错误' });
});

setInterval(deleteExpiredSessions, 3600 * 1000).unref();

const server = app.listen(PORT, '127.0.0.1', () => {
  console.log(`AI platform server running at http://127.0.0.1:${PORT}`);
  console.log(`One API upstream: ${ONEAPI_BASE}`);
  console.log(`Default admin: admin / ${ADMIN_PASSWORD}`);
});
server.headersTimeout = 66000;
server.requestTimeout = 300000;
server.keepAliveTimeout = 65000;
