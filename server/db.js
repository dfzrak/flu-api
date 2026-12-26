import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { DATA_DIR, DB_PATH, ADMIN_PASSWORD } from './config.js';
import { hashPassword, generateSessionToken } from './auth.js';

fs.mkdirSync(DATA_DIR, { recursive: true });
export const db = new DatabaseSync(DB_PATH);

const now = () => Date.now();

export function initDb() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user',
      status INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS wallets (
      user_id INTEGER PRIMARY KEY,
      balance INTEGER NOT NULL DEFAULT 0,
      real_balance INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS wallet_transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      type TEXT NOT NULL,
      amount INTEGER NOT NULL,
      balance_after INTEGER NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS api_keys (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      key_hash TEXT NOT NULL UNIQUE,
      key_prefix TEXT NOT NULL,
      status INTEGER NOT NULL DEFAULT 1,
      quota INTEGER NOT NULL DEFAULT 0,
      used_quota INTEGER NOT NULL DEFAULT 0,
      allowed_models TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      last_used_at INTEGER
    );

    CREATE TABLE IF NOT EXISTS model_prices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      model TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL,
      provider TEXT NOT NULL DEFAULT 'DeepSeek',
      input_price REAL NOT NULL DEFAULT 0,
      output_price REAL NOT NULL DEFAULT 0,
      enabled INTEGER NOT NULL DEFAULT 1,
      description TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS usage_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      api_key_id INTEGER,
      model TEXT NOT NULL,
      prompt_tokens INTEGER NOT NULL DEFAULT 0,
      completion_tokens INTEGER NOT NULL DEFAULT 0,
      total_tokens INTEGER NOT NULL DEFAULT 0,
      cost INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'success',
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payment_orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      amount INTEGER NOT NULL,
      pay_amount REAL NOT NULL DEFAULT 0,
      credits INTEGER NOT NULL,
      method TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      payer_note TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      submitted_at INTEGER,
      reviewed_at INTEGER,
      reviewed_by INTEGER
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      sender_role TEXT NOT NULL,
      sender_id INTEGER NOT NULL,
      body TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      read_at INTEGER
    );

    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
    CREATE INDEX IF NOT EXISTS idx_keys_user ON api_keys(user_id);
    CREATE INDEX IF NOT EXISTS idx_usage_user ON usage_logs(user_id);
    CREATE INDEX IF NOT EXISTS idx_tx_user ON wallet_transactions(user_id);
    CREATE INDEX IF NOT EXISTS idx_payment_user ON payment_orders(user_id);
    CREATE INDEX IF NOT EXISTS idx_messages_user ON messages(user_id);
  `);

  ensureColumn('model_prices', 'cache_hit_price', 'REAL NOT NULL DEFAULT 0');
  ensureColumn('wallets', 'real_balance', 'INTEGER NOT NULL DEFAULT 0');
  // 老用户没有赠送比例：显示余额等于实际余额。
  try {
    db.prepare('UPDATE wallets SET real_balance = balance WHERE real_balance = 0 AND balance > 0').run();
  } catch (error) {
    console.error('[db] 无法初始化 real_balance：', error.message);
  }
  ensureColumn('model_prices', 'time_factor_enabled', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn('model_prices', 'service_fee_rate', 'REAL NOT NULL DEFAULT 0.4285714285714286');
  ensureColumn('usage_logs', 'provider_cost', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('payment_orders', 'pay_amount', 'REAL NOT NULL DEFAULT 0');
  ensureColumn('api_keys', 'model_group', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('model_prices', 'official_input_price', 'REAL NOT NULL DEFAULT 0');
  ensureColumn('model_prices', 'official_output_price', 'REAL NOT NULL DEFAULT 0');

  // 用户名大小写不敏感唯一，防止 Admin / admin 并存
  try {
    db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_nocase ON users(username COLLATE NOCASE)');
  } catch (error) {
    console.error('[db] 无法创建用户名唯一索引，存在重复用户名，请先清理：', error.message);
  }
  // 所有模型至少保留约 42.86% 服务费，对应 30% 标准毛利率。
  try {
    const targetFee = 1 / 0.7 - 1;
    db.prepare('UPDATE model_prices SET service_fee_rate = ? WHERE service_fee_rate IS NULL OR service_fee_rate < ?').run(targetFee, targetFee);
  } catch (error) {
    console.error('[db] 无法执行最低服务费保护：', error.message);
  }
  seedModels();
  seedAdmin();
}

function ensureColumn(table, column, ddl) {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all();
  if (!columns.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${ddl}`);
  }
}

function seedModels() {
  const models = [
    {
      model: 'deepseek-flash',
      display_name: 'DeepSeek V4.1 Flash',
      provider: 'DeepSeek',
      input_price: 1.62,
      output_price: 6.48,
      cache_hit_price: 0.032,
      description: 'DeepSeek-V4.1-Flash-1214：支持思考模式、1M 上下文、视觉和工具调用，适合通用对话与 Agent。',
    },
    {
      model: 'deepseek-v4-pro',
      display_name: 'DeepSeek V4 Pro',
      provider: 'DeepSeek',
      input_price: 7.13,
      output_price: 21.38,
      cache_hit_price: 0.234,
      description: 'DeepSeek-V4-Pro-0813：面向复杂推理、代码和数学任务的高质量模型。',
    },
  ];
  const stmt = db.prepare(
    `INSERT OR IGNORE INTO model_prices
      (model, display_name, provider, input_price, output_price, cache_hit_price, enabled, description)
     VALUES (?, ?, ?, ?, ?, ?, 1, ?)`
  );
  for (const m of models) {
    stmt.run(
      m.model,
      m.display_name,
      m.provider,
      m.input_price,
      m.output_price,
      m.cache_hit_price,
      m.description
    );
  }
  // 旧版 DeepSeek API 兼容名已停用，避免继续出现在模型广场
  db.prepare("UPDATE model_prices SET enabled = 0 WHERE model IN ('deepseek-chat', 'deepseek-reasoner')").run();
}

function seedAdmin() {
  const existing = db.prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1").get();
  if (existing) return;
  const createdAt = now();
  const result = db
    .prepare(
      `INSERT INTO users (username, password_hash, role, status, created_at)
       VALUES (?, ?, 'admin', 1, ?)`
    )
    .run('admin', hashPassword(ADMIN_PASSWORD), createdAt);
  const userId = Number(result.lastInsertRowid);
  db.prepare('INSERT OR IGNORE INTO wallets (user_id, balance, updated_at) VALUES (?, ?, ?)').run(
    userId,
    100000,
    createdAt
  );
  console.log(`[seed] admin created: admin / ${ADMIN_PASSWORD} (balance 100000 credits)`);
}

export function findUserByUsername(username) {
  return db.prepare('SELECT * FROM users WHERE username = ? COLLATE NOCASE').get(String(username || '').trim());
}

export function findUserById(id) {
  return db.prepare('SELECT * FROM users WHERE id = ?').get(id);
}

export function createUser(username, passwordHash) {
  const createdAt = now();
  const normalizedUsername = String(username || '').trim().toLowerCase();
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = db
      .prepare(
        `INSERT INTO users (username, password_hash, role, status, created_at)
         VALUES (?, ?, 'user', 1, ?)`
      )
      .run(normalizedUsername, passwordHash, createdAt);
    const userId = Number(result.lastInsertRowid);
    db.prepare('INSERT INTO wallets (user_id, balance, updated_at) VALUES (?, 0, ?)').run(
      userId,
      createdAt
    );
    db.exec('COMMIT');
    return findUserById(userId);
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function createSession(userId, days = 7) {
  const token = generateSessionToken();
  const expiresAt = now() + days * 24 * 3600 * 1000;
  deleteExpiredSessions();
  db.prepare('INSERT INTO sessions (token, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)').run(
    token,
    userId,
    expiresAt,
    now()
  );
  // 单个账号最多保留最近 5 个有效会话，防止会话表无限增长
  const stale = db
    .prepare(
      `SELECT token FROM sessions WHERE user_id = ? ORDER BY created_at DESC LIMIT -1 OFFSET 5`
    )
    .all(userId);
  for (const row of stale) deleteSession(row.token);
  return token;
}

export function getUserBySession(token) {
  if (!token) return null;
  const row = db
    .prepare(
      `SELECT u.*, s.token AS session_token, s.expires_at
       FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token = ? AND s.expires_at > ? AND u.status = 1`
    )
    .get(token, now());
  return row || null;
}

export function deleteSession(token) {
  if (!token) return;
  db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
}

export function deleteExpiredSessions() {
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now());
}

export function getWallet(userId) {
  let wallet = db.prepare('SELECT * FROM wallets WHERE user_id = ?').get(userId);
  if (!wallet) {
    db.prepare('INSERT INTO wallets (user_id, balance, updated_at) VALUES (?, 0, ?)').run(userId, now());
    wallet = db.prepare('SELECT * FROM wallets WHERE user_id = ?').get(userId);
  }
  return wallet;
}

export function adjustBalance(userId, delta, type, note = '') {
  db.exec('BEGIN IMMEDIATE');
  try {
    const wallet = getWallet(userId);
    const next = Number(wallet.balance) + Number(delta);
    const nextReal = Number(wallet.real_balance || 0) + Number(delta);
    if (next < 0 || nextReal < 0) {
      const error = new Error('INSUFFICIENT_BALANCE');
      error.code = 'INSUFFICIENT_BALANCE';
      throw error;
    }
    db.prepare('UPDATE wallets SET balance = ?, real_balance = ?, updated_at = ? WHERE user_id = ?').run(
      next,
      nextReal,
      now(),
      userId
    );
    db.prepare(
      `INSERT INTO wallet_transactions (user_id, type, amount, balance_after, note, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(userId, type, Number(delta), next, note, now());
    db.exec('COMMIT');
    return next;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function listTransactions(userId, limit = 50) {
  return db
    .prepare(
      `SELECT id, type, amount, balance_after, note, created_at
       FROM wallet_transactions WHERE user_id = ? ORDER BY id DESC LIMIT ?`
    )
    .all(userId, Number(limit));
}

export function listModels(onlyEnabled = true) {
  const where = onlyEnabled ? 'WHERE enabled = 1' : '';
  return db
    .prepare(
      `SELECT id, model, display_name, provider, input_price, output_price, cache_hit_price, official_input_price, official_output_price, time_factor_enabled, service_fee_rate, enabled, description, group_multiplier
       FROM model_prices ${where} ORDER BY id ASC`
    )
    .all();
}

export function getModelByName(model) {
  return db.prepare('SELECT * FROM model_prices WHERE model = ?').get(model);
}

export function updateModelPrice(id, inputPrice, outputPrice, enabled, cacheHitPrice) {
  db.prepare(
    'UPDATE model_prices SET input_price = ?, output_price = ?, cache_hit_price = ?, enabled = ? WHERE id = ?'
  ).run(Number(inputPrice), Number(outputPrice), Number(cacheHitPrice) || 0, enabled ? 1 : 0, Number(id));
  return db.prepare('SELECT * FROM model_prices WHERE id = ?').get(Number(id));
}

export function upsertImportedModel({ model, display_name, provider, input_price, output_price, cache_hit_price, description, time_factor_enabled = 0, service_fee_rate = 1 / 0.7 - 1, official_input_price, official_output_price }) {
  db.prepare(
    `INSERT INTO model_prices
      (model, display_name, provider, input_price, output_price, cache_hit_price, official_input_price, official_output_price, time_factor_enabled, service_fee_rate, enabled, description)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
     ON CONFLICT(model) DO UPDATE SET
       display_name = excluded.display_name,
       provider = excluded.provider,
       input_price = excluded.input_price,
       output_price = excluded.output_price,
       cache_hit_price = excluded.cache_hit_price,
       official_input_price = excluded.official_input_price,
       official_output_price = excluded.official_output_price,
       time_factor_enabled = excluded.time_factor_enabled,
       service_fee_rate = excluded.service_fee_rate,
       enabled = 1,
       description = excluded.description`
  ).run(
    model,
    display_name,
    provider,
    Number(input_price) || 0,
    Number(output_price) || 0,
    Number(cache_hit_price) || 0,
    Number(official_input_price) || 0,
    Number(official_output_price) || 0,
    time_factor_enabled ? 1 : 0,
    Number(service_fee_rate) || 1 / 0.7 - 1,
    description || ''
  );
}

export function listApiKeys(userId) {
  return db
    .prepare(
      `SELECT id, name, key_prefix, status, quota, used_quota, allowed_models, model_group, created_at, last_used_at
       FROM api_keys WHERE user_id = ? ORDER BY id DESC`
    )
    .all(userId);
}

export function createApiKey(userId, name, quota, allowedModels, keyHash, keyPrefix, modelGroup = '') {
  const result = db
    .prepare(
      `INSERT INTO api_keys (user_id, name, key_hash, key_prefix, status, quota, used_quota, allowed_models, model_group, created_at)
       VALUES (?, ?, ?, ?, 1, ?, 0, ?, ?, ?)`
    )
    .run(userId, name, keyHash, keyPrefix, Number(quota) || 0, allowedModels || '', modelGroup || '', now());
  return Number(result.lastInsertRowid);
}

export function deleteApiKey(userId, id) {
  const result = db.prepare('DELETE FROM api_keys WHERE id = ? AND user_id = ?').run(Number(id), userId);
  return result.changes > 0;
}

export function findApiKeyByHash(keyHash) {
  return db
    .prepare(
      `SELECT k.*, u.status AS user_status, u.role AS user_role, w.balance AS balance, w.real_balance AS real_balance
       FROM api_keys k
       JOIN users u ON u.id = k.user_id
       JOIN wallets w ON w.user_id = k.user_id
       WHERE k.key_hash = ?`
    )
    .get(keyHash);
}

export function listUsage(userId, limit = 100) {
  return db
    .prepare(
      `SELECT id, api_key_id, model, prompt_tokens, completion_tokens, total_tokens, cost, provider_cost, status, created_at
       FROM usage_logs WHERE user_id = ? ORDER BY id DESC LIMIT ?`
    )
    .all(userId, Number(limit));
}

export function recordUsage({
  userId,
  apiKeyId = null,
  model,
  promptTokens = 0,
  completionTokens = 0,
  cost = 0,
  providerCost = 0,
  status = 'success',
}) {
  const total = Number(promptTokens) + Number(completionTokens);
  db.exec('BEGIN IMMEDIATE');
  try {
    const wallet = getWallet(userId);
    const displayAvail = Math.max(0, Number(wallet.balance) || 0);
    const realAvail = Math.max(0, Number(wallet.real_balance) || 0);
    const requestedCost = Math.max(0, Number(cost) || 0);
    // 实际扣费按 real_balance 计；显示余额按当前显示/实际比例同步扣减，绝不为负。
    const realCharge = Math.min(requestedCost, realAvail);
    const ratio = realAvail > 0 ? displayAvail / realAvail : 1;
    let displayCharge = Math.min(displayAvail, Math.round(realCharge * ratio));
    if (realCharge >= realAvail && realAvail > 0) displayCharge = displayAvail;
    const nextReal = realAvail - realCharge;
    const next = displayAvail - displayCharge;
    db.prepare('UPDATE wallets SET balance = ?, real_balance = ?, updated_at = ? WHERE user_id = ?').run(
      next,
      nextReal,
      now(),
      userId
    );
    if (displayCharge > 0) {
      db.prepare(
        `INSERT INTO wallet_transactions (user_id, type, amount, balance_after, note, created_at)
         VALUES (?, 'consume', ?, ?, ?, ?)`
      ).run(userId, -Number(displayCharge), next, `模型调用 ${model}`, now());
    }
    const billCost = realCharge;
    if (apiKeyId) {
      db.prepare('UPDATE api_keys SET used_quota = used_quota + ?, last_used_at = ? WHERE id = ?').run(
        Number(billCost),
        now(),
        Number(apiKeyId)
      );
    }
    db.prepare(
      `INSERT INTO usage_logs
        (user_id, api_key_id, model, prompt_tokens, completion_tokens, total_tokens, cost, provider_cost, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      userId,
      apiKeyId || null,
      model,
      Number(promptTokens) || 0,
      Number(completionTokens) || 0,
      total,
      Number(billCost) || 0,
      Number(providerCost) || 0,
      status,
      now()
    );
    db.exec('COMMIT');
    return { balance: next, totalTokens: total };
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function createMessage(userId, senderRole, senderId, body) {
  const text = String(body || '').trim().slice(0, 2000);
  if (!text) throw new Error('消息不能为空');
  const result = db
    .prepare('INSERT INTO messages (user_id, sender_role, sender_id, body, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(Number(userId), senderRole, Number(senderId), text, now());
  return db.prepare('SELECT * FROM messages WHERE id = ?').get(Number(result.lastInsertRowid));
}

export function listMessagesForUser(userId) {
  return db.prepare('SELECT * FROM messages WHERE user_id = ? ORDER BY id ASC LIMIT 500').all(Number(userId));
}

export function markMessagesRead(userId, readerRole) {
  const sender = readerRole === 'admin' ? 'user' : 'admin';
  db.prepare('UPDATE messages SET read_at = ? WHERE user_id = ? AND sender_role = ? AND read_at IS NULL').run(
    now(),
    Number(userId),
    sender
  );
}

export function listAdminConversations() {
  return db
    .prepare(
      `SELECT m.user_id, u.username, MAX(m.created_at) AS last_at, COUNT(*) AS total,
        SUM(CASE WHEN m.sender_role = 'user' AND m.read_at IS NULL THEN 1 ELSE 0 END) AS unread,
        (SELECT body FROM messages WHERE user_id = m.user_id ORDER BY id DESC LIMIT 1) AS last_body
       FROM messages m JOIN users u ON u.id = m.user_id
       GROUP BY m.user_id ORDER BY last_at DESC`
    )
    .all();
}

export function listUsers() {  return db
    .prepare(
      `SELECT u.id, u.username, u.role, u.status, u.created_at, w.balance
       FROM users u LEFT JOIN wallets w ON w.user_id = u.id
       ORDER BY u.id ASC`
    )
    .all();
}

export function getSetting(key) {
  const row = db.prepare('SELECT value FROM app_settings WHERE key = ?').get(String(key));
  return row ? row.value : null;
}

export function setSetting(key, value) {
  db.prepare(
    `INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  ).run(String(key), String(value), now());
  return getSetting(key);
}

export function getUserSavings(userId) {
  const rechargedRow = db
    .prepare(
      "SELECT COALESCE(SUM(CAST(ROUND(pay_amount * 100) AS INTEGER)), 0) AS total FROM payment_orders WHERE user_id = ? AND status = 'paid'"
    )
    .get(userId);
  const rows = db
    .prepare(
      `SELECT l.prompt_tokens, l.completion_tokens, l.cost,
              COALESCE(NULLIF(m.official_input_price, 0), m.input_price) AS oi,
              COALESCE(NULLIF(m.official_output_price, 0), m.output_price) AS oo
       FROM usage_logs l LEFT JOIN model_prices m ON m.model = l.model
       WHERE l.user_id = ?`
    )
    .all(userId);
  let officialCost = 0;
  let spent = 0;
  for (const row of rows) {
    const prompt = Number(row.prompt_tokens) || 0;
    const completion = Number(row.completion_tokens) || 0;
    const oi = Number(row.oi) || 0;
    const oo = Number(row.oo) || 0;
    officialCost += Math.ceil(((prompt / 1000000) * oi + (completion / 1000000) * oo) * 100);
    spent += Number(row.cost) || 0;
  }
  const wallet = getWallet(userId);
  const saved = officialCost - spent;
  return {
    recharged: Number(rechargedRow.total) || 0,
    spent,
    official_cost: officialCost,
    saved,
    saved_percent: officialCost > 0 ? Math.round((saved / officialCost) * 1000) / 10 : 0,
    requests: rows.length,
    balance: Number(wallet.balance) || 0,
  };
}

export function getAdminStats() {
  const users = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
  const balance = db.prepare('SELECT COALESCE(SUM(balance), 0) AS s FROM wallets').get().s;
  const requests = db.prepare('SELECT COUNT(*) AS c FROM usage_logs').get().c;
  const cost = db.prepare('SELECT COALESCE(SUM(cost), 0) AS s FROM usage_logs').get().s;
  const providerCost = db.prepare('SELECT COALESCE(SUM(provider_cost), 0) AS s FROM usage_logs').get().s;
  return {
    users,
    balance,
    requests,
    cost: Number(cost) || 0,
    providerCost: Number(providerCost) || 0,
    profit: (Number(cost) || 0) - (Number(providerCost) || 0),
  };
}

export function updateUserPassword(userId, passwordHash) {
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(passwordHash, Number(userId));
}

export function createPaymentOrder(userId, amountYuan, credits, method) {
  const result = db
    .prepare(
      `INSERT INTO payment_orders (user_id, amount, pay_amount, credits, method, status, created_at)
       VALUES (?, ?, ?, ?, ?, 'pending', ?)`
    )
    .run(userId, Number(amountYuan), Number(amountYuan), Number(credits), method, now());
  return getPaymentOrder(Number(result.lastInsertRowid));
}

export function updatePaymentOrderPayAmount(id, payAmount) {
  const pay = Math.round(Number(payAmount) * 100) / 100;
  db.prepare('UPDATE payment_orders SET pay_amount = ?, credits = ? WHERE id = ?').run(
    pay,
    Math.round(pay * 100),
    Number(id)
  );
  return getPaymentOrder(id);
}

export function getPaymentOrder(id) {
  return db.prepare('SELECT * FROM payment_orders WHERE id = ?').get(Number(id));
}

export function listPaymentOrders(userId) {
  return db
    .prepare('SELECT * FROM payment_orders WHERE user_id = ? ORDER BY id DESC LIMIT 50')
    .all(userId);
}

export function listAdminPaymentOrders() {
  return db
    .prepare(
      `SELECT p.*, u.username
       FROM payment_orders p JOIN users u ON u.id = p.user_id
       WHERE p.status IN ('pending', 'submitted')
       ORDER BY CASE p.status WHEN 'submitted' THEN 0 ELSE 1 END, p.id DESC
       LIMIT 100`
    )
    .all();
}

export function submitPaymentOrder(userId, id, payerNote) {
  const order = getPaymentOrder(id);
  if (!order || order.user_id !== userId) {
    const error = new Error('订单不存在');
    error.code = 'NOT_FOUND';
    throw error;
  }
  if (order.status !== 'pending') {
    const error = new Error('订单当前状态不可提交');
    error.code = 'INVALID_STATUS';
    throw error;
  }
  db.prepare(
    `UPDATE payment_orders SET status = 'submitted', payer_note = ?, submitted_at = ? WHERE id = ?`
  ).run(String(payerNote || '').slice(0, 200), now(), Number(id));
  return getPaymentOrder(id);
}

export function confirmPaymentOrder(id, adminId) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const order = getPaymentOrder(id);
    if (!order) {
      const error = new Error('订单不存在');
      error.code = 'NOT_FOUND';
      throw error;
    }
    if (!['pending', 'submitted'].includes(order.status)) {
      const error = new Error('订单已处理');
      error.code = 'INVALID_STATUS';
      throw error;
    }
    const paidCents = Math.round(Number(order.pay_amount || order.amount) * 100);
    const tierYuan = Number(order.amount);
    const bonusTiers = { 10: 2000, 30: 5000, 50: 7000, 100: 15000 };
    const credits = bonusTiers[tierYuan] || paidCents;
    const wallet = getWallet(order.user_id);
    const next = Number(wallet.balance) + credits;
    const nextReal = Number(wallet.real_balance || 0) + paidCents;
    db.prepare('UPDATE wallets SET balance = ?, real_balance = ?, updated_at = ? WHERE user_id = ?').run(
      next,
      nextReal,
      now(),
      order.user_id
    );
    db.prepare(
      `INSERT INTO wallet_transactions (user_id, type, amount, balance_after, note, created_at)
       VALUES (?, 'recharge', ?, ?, ?, ?)`
    ).run(order.user_id, credits, next, `充值订单 #${order.id}（${order.method}）`, now());
    db.prepare(
      `UPDATE payment_orders SET status = 'paid', credits = ?, reviewed_at = ?, reviewed_by = ? WHERE id = ?`
    ).run(credits, now(), adminId, Number(id));
    db.exec('COMMIT');
    return { order: getPaymentOrder(id), balance: next };
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function rejectPaymentOrder(id, adminId, reason = '') {
  const order = getPaymentOrder(id);
  if (!order) {
    const error = new Error('订单不存在');
    error.code = 'NOT_FOUND';
    throw error;
  }
  db.prepare(
    `UPDATE payment_orders SET status = 'rejected', payer_note = ?, reviewed_at = ?, reviewed_by = ? WHERE id = ?`
  ).run(String(reason || order.payer_note || '').slice(0, 200), now(), adminId, Number(id));
  return getPaymentOrder(id);
}
