# AI 集合平台原型（ik API）

自用 AI API 集合平台 MVP：用户、钱包、模拟充值、API Key、模型广场、Playground、用量日志、管理后台。底层由 One API 负责转发 DeepSeek。

## 已实现

- 用户注册 / 登录 / 退出
- 钱包余额、模拟充值、资金流水
- API Key 创建、删除、额度、用量统计
- 模型广场（DeepSeek V4.1 Flash / V4 Pro）
- Playground 在线测试
- OpenAI 兼容接口：`POST /v1/chat/completions`、`GET /v1/models`
- 用量日志与扣费
- 管理后台：用户余额调整、统计、模型价格

## 启动

1. 先确保 One API 已启动：桌面「One API 中转站」快捷方式，监听 `127.0.0.1:3000`。
2. 双击桌面「AI 集合平台」快捷方式，或 `start-platform.bat`。
3. 浏览器打开：`http://127.0.0.1:8787`
4. 管理员账号：`admin`，密码以本地 `ADMIN_CREDENTIALS.txt` 为准（首次部署默认密码请立即修改）。

## 客户端调用

- Base URL：`http://127.0.0.1:8787/v1`
- API Key：在平台「API Key」页面创建
- 模型：`deepseek-flash`、`deepseek-v4-pro`

```bash
curl http://127.0.0.1:8787/v1/chat/completions \
  -H "Authorization: Bearer sk-平台Key" \
  -H "Content-Type: application/json" \
  -d '{"model":"deepseek-flash","messages":[{"role":"user","content":"你好"}]}'
```

## 计费规则

- 界面统一显示人民币（内部用“分”存储：100 分 = 1 元）
- 模型价格单位：元 / 百万 tokens，可在管理后台修改
- 调用成功后按上游返回的 usage 扣费
- 流式调用会解析 usage；没有 usage 时按字符数估算
- 充值订单：到账金额 = 实际支付金额（V免签识别金额如 10.01 元，到账 ¥10.01）

## 技术栈

- 后端：Node.js 24 + Express + `node:sqlite`
- 前端：React 18 + Vite + TypeScript
- 网关：One API v0.6.10 + DeepSeek
- 数据：`server/data/platform.db`（SQLite）

## 目录

```text
ai-platform/
  server/
    index.js      后端 API 与转发
    db.js         SQLite 表与数据操作
    auth.js       密码哈希、会话、API Key 哈希
    config.js     端口、One API 地址、令牌路径
  web/
    src/App.tsx   前端页面
    src/styles.css
  start-platform.bat
```

## 开发

```powershell
# 后端
cd D:\dsh\ai-platform
npm install
npm start

# 前端开发模式
cd D:\dsh\ai-platform\web
npm install
npm run dev
```

前端开发服务器 `http://127.0.0.1:5173`，代理 `/api` 和 `/v1` 到 `8787`。

## 重置数据

停止平台后删除 `server/data/platform.db`，再次启动会自动建表并创建默认管理员。

## AIHubMix 全量模型

- 模型源：`https://aihubmix.com/api/v1/models`
- 只保留各系列最新/呼声高的模型，清理旧版本：规则在 `server/model-retention.js`，当前保留 93 个（91 个模型 + `deepseek-flash` / `deepseek-v4-pro` 两个别名；OpenAI 系列包含 GPT 5.5、5.6、6、6.1、6.2、6.3）
- 模型名保留 AIHubMix 英文原名（例如 DeepSeek V4.1 Flash、Gemini Helium），简介自动生成中文说明（能力、输入模态、上下文、最大输出、免费标记）
- 更新模型：修改 `server/model-retention.js` 后运行 `node server/import-aihubmix.js`，会导入新模型并删除不在保留清单里的旧模型
- AIHubMix 充值后运行 `node server/import-aihubmix.js` 和 `node server/activate-aihubmix.js`，会刷新价格并启用全部模型
- 上游成本预算（全自动，无需手动填金额）：
  - 用模型 API Key 调用 AIHubMix `/dashboard/billing/usage` 获取累计消耗美元
  - 自动读取平台 `payment_orders` 已到账充值总额，按「已收款 ÷ 1.35 = 应留上游成本」计算预算，再减去 AIHubMix 已消耗成本（× 7.1 汇率）
  - `GET /api/admin/upstream/balance` 返回 `mode: budget`，每 30 秒刷新
  - 如果以后有 Management Key（fd 开头），可在面板「高级」中保存，改为直连 `/api/user/self` 查询真实余额
- 用户省钱对比：`GET /api/me/savings` 用官方公开参考价（models.dev 官方 provider 价格，导入时写入 `official_input_price` / `official_output_price`）计算同样用量在官方直充需要多少，对比平台实际扣费与已节省金额/比例；首页「我的用量对比」展示
- 定价策略：AIHubMix 模型按基础成本价 + 35% 服务费，模型广场显示用户实际扣费价（`sell_input_price` / `sell_output_price`）
- 其余非 chat 接口的模型（Responses/Claude/Gemini 专用接口）以及图片/视频/TTS 模型暂未接入，因为当前平台只支持 Chat Completions 计费
- SEO：已加入 title/description/keywords、robots.txt、sitemap.xml 和静态兜底内容；要真正被搜索引擎收录，还需要公网域名 + 公网服务器 + HTTPS，并到百度/Google/Bing 提交站点

## Logo

- `web/public/logo.png`：ik API logo（由 Pollinations 生图模型生成，中分头发型灵感），已作为网站 favicon 和登录页来源说明使用
- 桌面副本：`C:\Users\62516\Desktop\ik-api-logo.png`（512×512，47 KB，PNG）、`ik-api-logo.webp`（512×512，17 KB，WebP）
- 生成脚本：`ops/gen-ai-logo.py`

## 安全加固记录

- 用户名大小写不敏感唯一索引：`Admin`、`admin` 不能同时注册
- 注册用户名统一转小写，登录不区分大小写
- 密码长度要求 8–128 位
- 每个账号最多保留最近 5 个有效会话，过期会话自动清理
- 登录失败 8 次锁定 15 分钟；注册每小时每 IP 限 10 次；全局限流和 `/v1` 限流
- 写操作 Origin 校验防 CSRF；API 使用 SameSite Cookie + 登录后 HTTPS Secure
- 安全响应头、CSP、危险路径拦截、请求体上限、请求超时
- 看门狗计划任务每 2 分钟巡检 3000/8080/8787 和 Tailscale Funnel
- 每日 03:30 自动数据库备份，保留 14 份

## 公网访问（Tailscale Funnel，免费）

当前公网地址：

```text
https://dfzrak.tail9f2358.ts.net/
```

备用端口地址（同样可用）：

```text
https://dfzrak.tail9f2358.ts.net:8443/
```

- 由 Tailscale Funnel 把本机 `127.0.0.1:8787` 暴露到公网
- 电脑需要保持开机、联网，Tailscale 和平台服务需要运行
- V免签仍只在本机/局域网运行，不暴露到公网
- 公网访问后请立即修改默认管理员密码（本地 `ADMIN_CREDENTIALS.txt` 保存了当前密码）

重新开启 Funnel：

```powershell
tailscale funnel --https=443 --bg --yes 8787
tailscale funnel --https=8443 --bg --yes 8787
```

## 模型分组与 API Key 限制

- 模型广场按系列分组：DeepSeek、OpenAI GPT、Claude、Gemini、Qwen、GLM、Kimi、MiniMax、豆包、文心、混元、MiMo、Llama/Muse、Mistral、Grok 等
- 创建 API Key 时可选择「可用模型分组」；不选表示全部分组
- 分组 Key 调用 `GET /v1/models` 只返回该分组模型；调用其他分组的模型返回 403
- 教程页包含通用 Agent 配置说明（Chatbox / Cherry Studio / Cursor / Cline / Dify / OpenAI SDK 等 OpenAI 兼容客户端）

## 运维、安全与长期运行

- 看门狗：`ops/watchdog.ps1` 每 2 分钟由计划任务 `ikAPI-Watchdog` 执行，检查 3000 / 8080 / 8787 及 Tailscale Funnel，挂了自动拉起
- 登录自启动：开始菜单启动文件夹 `ikAPI-watchdog.vbs`
- 每日备份：计划任务 `ikAPI-Backup` 每天 03:30 执行 `ops/backup.bat`，`VACUUM INTO` 备份到 `backups/`，保留 14 份
- 安全防护：安全响应头 + CSP、危险路径拦截、登录失败锁定（8 次 / 15 分钟）、注册限流、全局请求限流、API 限流（/v1 300 次/分钟）、CORS 限制、Secure Cookie（HTTPS 下）、请求体 4MB 上限
- 健康检查：`GET /api/health`
- 管理员密码保存在本地 `ADMIN_CREDENTIALS.txt`，不要上传或外传

## 注意

- 这是原型：支付使用个人经营码/支付宝码 + V免签通知，不是微信/支付宝官方商户接口；不包含发票/备案/生成式 AI 合规。
- 平台后端只监听 `127.0.0.1:8787`；One API 默认监听所有网卡，注意本机防火墙。
- One API 上游令牌路径：`D:\dsh\api-relay\API_TOKEN.txt`，可在 `server/config.js` 修改。
- 不要将 `server/data/platform.db`、API Key、管理员密码上传到公开仓库。
