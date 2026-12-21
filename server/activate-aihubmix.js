import fs from 'node:fs';
import './import-aihubmix.js';

const ONEApi = 'http://127.0.0.1:3000';
const credentialsPath = 'D:\\dsh\\api-relay\\ADMIN_CREDENTIALS.txt';
const aihubmixKeyPath = 'D:\\dsh\\api-relay\\aihubmix.key';

const cred = fs.readFileSync(credentialsPath, 'utf8').replace(/^\uFEFF/, '');
const username = cred.match(/^username=(.*)$/m)?.[1]?.trim();
const password = cred.match(/^password=(.*)$/m)?.[1]?.trim();
const key = fs.readFileSync(aihubmixKeyPath, 'utf8').trim();

if (!username || !password || !key) {
  throw new Error('缺少 One API 管理员凭据或 AIHubMix Key');
}

const login = await fetch(`${ONEApi}/api/user/login`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ username, password }),
});
const loginData = await login.json();
if (!loginData.success) throw new Error(`One API 登录失败: ${loginData.message}`);
const cookie = login.headers.get('set-cookie')?.split(';')[0] || '';

const getResp = await fetch(`${ONEApi}/api/channel/2`, { headers: { Cookie: cookie } });
const ch = await getResp.json();
if (!ch.success || !ch.data) throw new Error('One API 渠道 #2 不存在');

const channel = {
  ...ch.data,
  key,
  status: 1,
  base_url: 'https://aihubmix.com',
  priority: 10,
};
const update = await fetch(`${ONEApi}/api/channel/`, {
  method: 'PUT',
  headers: { 'Content-Type': 'application/json', Cookie: cookie },
  body: JSON.stringify(channel),
});
const updateData = await update.json();
if (!updateData.success) throw new Error(`启用 AIHubMix 渠道失败: ${updateData.message}`);
console.log('AIHubMix channel #2 enabled. All imported models are active.');
