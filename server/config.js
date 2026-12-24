import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(__dirname, '..');
export const SERVER_DIR = __dirname;
export const DATA_DIR = path.join(__dirname, 'data');
export const DB_PATH = path.join(DATA_DIR, 'platform.db');
export const WEB_DIST = path.join(ROOT, 'web', 'dist');
export const PORT = Number(process.env.PORT || 8787);
// 目标毛利率 20%：用户消费 100 元，模型成本 80 元，平台毛利 20 元。
// 售价 = 基础成本 × (1 + 0.25) = 基础成本 / 0.8
export const SERVICE_FEE_RATE = Number(process.env.SERVICE_FEE_RATE || 0.25);
export const FX_USD_CNY = Number(process.env.FX_USD_CNY || 7.1);
export const ONEAPI_BASE = process.env.ONEAPI_BASE || 'http://127.0.0.1:3000';
export const ONEAPI_TOKEN_FILE =
  process.env.ONEAPI_TOKEN_FILE || 'D:\\dsh\\api-relay\\API_TOKEN.txt';
export const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'admin123456';
export const VMQ_BASE = process.env.VMQ_BASE || 'http://127.0.0.1:8080';
export const VMQ_KEY_FILE = process.env.VMQ_KEY_FILE || 'D:\\dsh\\payment-vmq\\vmq.key';
export const VMQ_NOTIFY_URL =
  process.env.VMQ_NOTIFY_URL || 'http://127.0.0.1:8787/api/payment/vmq-notify';
export const PLATFORM_BASE = process.env.PLATFORM_BASE || 'http://127.0.0.1:8787';
export const AIHUBMIX_ACCESS_TOKEN_FILE =
  process.env.AIHUBMIX_ACCESS_TOKEN_FILE || 'D:\\dsh\\api-relay\\aihubmix-access-token.txt';
export const AIHUBMIX_KEY_FILE = process.env.AIHUBMIX_KEY_FILE || 'D:\\dsh\\api-relay\\aihubmix.key';

export function getAihubmixKey() {
  if (process.env.AIHUBMIX_API_KEY) return process.env.AIHUBMIX_API_KEY.trim();
  try {
    return fs.readFileSync(AIHUBMIX_KEY_FILE, 'utf8').replace(/^\uFEFF/, '').trim();
  } catch {
    return '';
  }
}

export function getAihubmixAccessToken() {
  if (process.env.AIHUBMIX_ACCESS_TOKEN) return process.env.AIHUBMIX_ACCESS_TOKEN.trim();
  try {
    return fs.readFileSync(AIHUBMIX_ACCESS_TOKEN_FILE, 'utf8').replace(/^\uFEFF/, '').trim();
  } catch {
    return '';
  }
}

let cachedOneApiToken = null;
let cachedVmqKey = null;

export function getVmqKey() {
  if (cachedVmqKey) return cachedVmqKey;
  if (process.env.VMQ_KEY) {
    cachedVmqKey = process.env.VMQ_KEY.trim();
    return cachedVmqKey;
  }
  try {
    cachedVmqKey = fs.readFileSync(VMQ_KEY_FILE, 'utf8').trim();
  } catch {
    cachedVmqKey = '';
  }
  return cachedVmqKey;
}

export function getOneApiToken() {
  if (cachedOneApiToken) return cachedOneApiToken;
  if (process.env.ONEAPI_TOKEN) {
    cachedOneApiToken = process.env.ONEAPI_TOKEN.trim();
    return cachedOneApiToken;
  }
  try {
    cachedOneApiToken = fs.readFileSync(ONEAPI_TOKEN_FILE, 'utf8').trim();
  } catch {
    cachedOneApiToken = '';
  }
  return cachedOneApiToken;
}

// 线路 Key：claude / gpt / gemini / grok，与 One API 中的渠道一一对应。
export const TOTOKENS_DIR =
  process.env.TOTOKENS_DIR || path.resolve(ROOT, '..', 'api-relay');
const cachedTotokensKeys = new Map();
export function getTotokensKey(provider) {
  const name = String(provider || '').toLowerCase();
  if (!['claude', 'gpt', 'gemini', 'grok'].includes(name)) return '';
  if (cachedTotokensKeys.has(name)) return cachedTotokensKeys.get(name);
  let key = '';
  try {
    key = fs.readFileSync(path.join(TOTOKENS_DIR, `totokens-${name}.key`), 'utf8').trim();
  } catch {
    key = '';
  }
  cachedTotokensKeys.set(name, key);
  return key;
}
