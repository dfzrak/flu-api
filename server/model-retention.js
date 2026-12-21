// 每个系列只保留最新/更新中的模型；旧模型导入时会被移除。
// 如需新增或调整，改这里后重新执行 node server/import-aihubmix.js
export const RETENTION_BY_GROUP = {
  deepseek: ['deepseek-v4.1-flash-1214', 'deepseek-v4-pro-0813'],
  openai: ['gpt-6.3-astra', 'gpt-6.2-sol', 'gpt-6.1-terra', 'gpt-6-luna'],
  anthropic: ['claude-fable-5-2', 'claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-5-5'],
  google: [
    'gemini-nano-banana-3',
    'gemini-4-neon',
    'gemini-helium',
    'gemini-4-hydrogen',
    'gemini-4-carbon',
    'gemini-nano-banana-2.1',
    'gemini-4-argon',
  ],
  qwen: ['qwen4-35b-a3b', 'qwen4-max', 'coding-qwen4-max-preview', 'qwen3.8-omni-flash', 'qwen3.8-flash'],
  zhipu: ['glm-5.4', 'coding-glm-5.4', 'coding-glm-5.4-free'],
  moonshot: [
    'kimi-k3.1-pro',
    'kimi-k3.1-pro-highspeed',
    'kimi-k3',
    'coding-kimi-k3',
    'coding-kimi-k3.1-pro',
    'coding-kimi-k3.1-pro-highspeed',
  ],
  minimax: ['minimax-m4', 'minimax-m3.1-flash', 'coding-minimax-m3.1-flash'],
  bytedance: ['doubao-seed-2-2-turbo', 'doubao-seed-2-1-pro', 'doubao-seed-2-1-turbo'],
  baidu: ['ernie-5.5-flash-preview', 'ernie-5.5-flash-preview-free'],
  tencent: ['hy4-flash', 'hy4'],
  xiaomi: [
    'mimo-v2.6-flash',
    'mimo-v2.6-pro',
    'mimo-v2.6-pro-ultraspeed',
    'coding-xiaomi-mimo-v2.6-flash',
    'xiaomi-mimo-v2.6-flash-free',
    'xiaomi-mimo-v2.6-pro-free',
  ],
  meta: ['muse-ember-1.1', 'muse-wonder', 'muse-spark-1.3', 'llama-4-maverick', 'llama-4-scout'],
  mistral: ['mistral-large-4-0'],
  xai: ['grok-4.7'],
  other: [
    'ergo-1.0',
    'step-5',
    'agnes-3.0-flash',
    'mai-thinking-1',
    'lfm-2.5-2.6b-free',
    'nemotron-3.5-lightning-free',
    'solar-pro4',
    'longcat-2.0',
    'inkling-2-small',
    'ling-3.1-flash',
    'daisyrose-27b',
    'intellect-4-free',
    'flint-v1.1-free',
    'particle-1-free',
    'lfm-3-1.7b-free',
  ],
};

export const KEEP_MODELS = new Set(Object.values(RETENTION_BY_GROUP).flat());

export const ALIAS_MODELS = {
  'deepseek-flash': { target: 'deepseek-v4.1-flash-1214', display_name: 'DeepSeek V4.1 Flash' },
  'deepseek-v4-pro': { target: 'deepseek-v4-pro-0813', display_name: 'DeepSeek V4 Pro' },
};
