# ik API AI 配置教程（给用户的 AI 阅读并执行）

你现在要帮助用户把他正在使用的 AI 客户端或 Agent 接入 **ik API**。

## 服务信息

- 平台名称：ik API
- Base URL：`{{BASE_URL}}/v1`
- 模型列表接口：`{{BASE_URL}}/v1/models`
- 常用测试模型：`deepseek-flash`
- 充值、API Key、模型广场：`{{BASE_URL}}/`

## 你的权限和边界

只做下面这件事：

> 帮助用户配置“他的 AI 软件或 Agent”连接 ik API。

不要做：

- 不要修改 ik API 服务器或网站
- 不要使用平台管理员账号
- 不要读取用户的其他文件、聊天记录、邮箱、支付信息、密码管理器
- 不要上传用户文件
- 不要删除或覆盖用户原有配置；修改前先备份
- 不要把 API Key 写进教程、截图、日志或公开位置
- 不要替用户付款，不要操作网银、支付宝、微信支付

## 第一步：让用户准备 API Key

请先让用户自己在 ik API 网站完成：

1. 打开 `{{BASE_URL}}/`
2. 登录或注册
3. 进入「API Key」
4. 创建 API Key
5. 选择模型分组：不确定就选「全部分组」
6. 复制 `sk-` 开头的 Key

让用户把 `sk-` 开头的 Key 提供给你，由你写入对应软件的本地配置（Codex 写入 `auth.json`）。不要主动读取用户剪贴板，也不要把完整 Key 输出到聊天里或写进公开文件。

## 第二步：按客户端配置

### 配置 Codex 时你必须全部做完

如果用户使用 Codex，不要只给步骤，直接按下面完成：

1. 备份 `config.toml` 和 `auth.json`（如果存在）
2. 把统一配置写入 `config.toml`（只保留 ikapi 这一套，不要同时写两套 provider）
3. 把 Key 写入 `auth.json`，必须是 UTF-8 无 BOM
4. 运行下方测试命令，确认返回 `OK`
5. 把测试结果告诉用户

不要使用 `env_key` 或环境变量方式，也不要让用户在“两套配置”里自己选。

### Codex CLI（已实测可用）

> **重要：长任务防重连**
> 如果 Codex 在长任务、长对话时反复重连，必须在 `config.toml` 的 `[model_providers.ikapi]` 段里加入下面两行，然后完全退出并重新打开 Codex：
> ```toml
> stream_idle_timeout_ms = 900000
> stream_max_retries = 10
> ```
> 已经配置过 Codex 的用户也要单独补上这两行；不加时短对话正常，长任务容易重连。

配置文件：

- Windows：`C:\Users\用户名\.codex\config.toml`
- macOS / Linux：`~/.codex/config.toml`

先备份原文件，然后在文件里修改或追加。`model` 必须换成用户这个 API Key 分组内可用的模型 ID（可以让用户先看模型广场，或用 Key 请求 `{{BASE_URL}}/v1/models` 查看）：

```toml
model = "gpt-6.3-astra"   # Codex 请用 GPT / Claude / Gemini / Grok 模型；DeepSeek 不支持 Responses 接口
model_provider = "ikapi"
model_reasoning_effort = "medium"

[model_providers.ikapi]
name = "ik API"
base_url = "{{BASE_URL}}/v1"
wire_api = "responses"
requires_openai_auth = true

# 长任务时模型可能长时间思考、暂时没有输出，放宽空闲超时和自动重试次数
stream_idle_timeout_ms = 900000
stream_max_retries = 10
```

把 Key 写进 `~/.codex/auth.json`（推荐方式，已实测）：

```json
{
  "auth_mode": "apikey",
  "OPENAI_API_KEY": "sk-用户的Key"
}
```

重要：`auth.json` 必须是 **UTF-8 无 BOM**。如果文件开头多了 BOM（`EF BB BF`），Codex 会读不到 Key，请求返回 `401 API Key 无效`。不要用 PowerShell 的 `Set-Content -Encoding UTF8`；如需脚本写入，用 `[IO.File]::WriteAllText($path, $text, [Text.UTF8Encoding]::new($false))`。

Codex 只有这一种配置方式：**写 `config.toml` + 写 `auth.json`**。不要改用 `env_key` 或环境变量方式，用户换终端或重启后容易失效。

测试：

```powershell
codex exec --skip-git-repo-check --sandbox read-only "Reply with exactly: OK"
```

看到 `OK` 即配置成功。`Model metadata not found` 是自定义模型名称的提示，不影响使用。

注意：
- 用户原有 `config.toml` 中的其他 provider 或 MCP 配置不要删除，只追加或修改 ik API 相关字段。
- 模型 ID 不在 Key 分组内会返回 `403`。
- 如果用户本机开着系统代理（如 `127.0.0.1:7890`），把站点域名加入 `NO_PROXY`，否则请求可能被转发到其他实例，出现 `401 / 402`。

### Cursor

如果 AI 能操作图形界面，按下面做；否则把步骤告诉用户：

1. 打开 Settings → Models
2. OpenAI API Key 填用户的 `sk-` Key
3. Override OpenAI Base URL 填 `{{BASE_URL}}/v1`
4. 在 Models 中添加 `deepseek-flash`
5. 保存后发送“你好”测试

### Cline / Roo Code

1. API Provider 选 **OpenAI Compatible**
2. Base URL 填 `{{BASE_URL}}/v1`
3. API Key 填用户的 `sk-` Key
4. Model ID 填 `deepseek-flash`
5. 保存后发送“你好”测试

### Continue

在 Continue 的 `config.yaml` 添加：

```yaml
name: ik API
version: 0.0.1
schema: v1
models:
  - name: deepseek-flash
    provider: openai
    model: deepseek-flash
    apiBase: "{{BASE_URL}}/v1"
    apiKey: "sk-用户的Key"
```

### Chatbox / Cherry Studio / Open WebUI

- 提供商类型：OpenAI Compatible / OpenAI 兼容
- API 地址 / Base URL：`{{BASE_URL}}/v1`
- API Key：用户的 `sk-` Key
- 模型：`deepseek-flash`，或点击获取模型

### Claude Code

Claude Code 默认只支持 Anthropic 协议，不能直接填这个 OpenAI 兼容地址。不要强行填写，也不要修改系统级代理。告诉用户优先使用 Codex、Cursor、Cline、Roo Code、Continue、Chatbox 等；如果必须使用 Claude Code，需要额外的协议转换器。

## 验证配置

优先使用客户端自带测试功能，发送：

```text
Reply with exactly: OK
```

或者用 API 验证：

```bash
curl "{{BASE_URL}}/v1/chat/completions" \
  -H "Authorization: Bearer 用户的Key" \
  -H "Content-Type: application/json" \
  -d '{"model":"deepseek-flash","messages":[{"role":"user","content":"Reply with exactly: OK"}]}'
```

可能问题：

- 401：Key 错误或没有带上 Bearer
- 402：余额不足
- 403：这个 Key 的模型分组不允许该模型
- 404：Base URL 少写或多写 `/v1`
- 502：模型服务暂时不可用，稍后重试

## 结束

配置和测试完成后，只告诉用户：

- 已配置的软件名称
- 使用的模型 ID
- 测试是否成功
- 如何撤销或恢复原配置

不要保存用户的 API Key、截图或私密信息。
