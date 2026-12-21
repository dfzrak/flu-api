export const MODEL_GROUPS = [
  { key: 'deepseek', name: 'DeepSeek 系列' },
  { key: 'openai', name: 'OpenAI GPT 系列' },
  { key: 'anthropic', name: 'Claude 系列' },
  { key: 'google', name: 'Gemini 系列' },
  { key: 'qwen', name: '通义千问 Qwen 系列' },
  { key: 'zhipu', name: '智谱 GLM 系列' },
  { key: 'moonshot', name: 'Kimi / 月之暗面系列' },
  { key: 'minimax', name: 'MiniMax 系列' },
  { key: 'bytedance', name: '豆包 / 字节系列' },
  { key: 'baidu', name: '百度文心系列' },
  { key: 'tencent', name: '腾讯混元系列' },
  { key: 'xiaomi', name: '小米 MiMo 系列' },
  { key: 'meta', name: 'Meta Llama / Muse 系列' },
  { key: 'mistral', name: 'Mistral 系列' },
  { key: 'xai', name: 'Grok / xAI 系列' },
  { key: 'other', name: '其他模型' },
];

const GROUP_BY_NAME = new Map(MODEL_GROUPS.map((g) => [g.key, g.name]));

const VENDOR_TO_GROUP = {
  deepseek: 'deepseek',
  openai: 'openai',
  anthropic: 'anthropic',
  google: 'google',
  alibaba: 'qwen',
  zhipu: 'zhipu',
  moonshot: 'moonshot',
  minimax: 'minimax',
  bytedance: 'bytedance',
  baidu: 'baidu',
  tencent: 'tencent',
  xiaomi: 'xiaomi',
  meta: 'meta',
  mistral: 'mistral',
  xai: 'xai',
};

const PREFIX_RULES = [
  ['deepseek', ['deepseek']],
  ['anthropic', ['claude']],
  ['google', ['gemini', 'gemma']],
  ['openai', ['gpt', 'chatgpt', 'codex', 'o1', 'o3', 'o4', 'davinci', 'babbage']],
  ['qwen', ['qwen', 'qwq']],
  ['zhipu', ['glm', 'chatglm', 'codegeex', 'coding-glm']],
  ['moonshot', ['kimi', 'moonshot']],
  ['minimax', ['minimax']],
  ['bytedance', ['doubao', 'seed', 'seedream', 'seedance']],
  ['baidu', ['ernie']],
  ['tencent', ['hunyuan', 'hy']],
  ['xiaomi', ['mimo']],
  ['meta', ['llama', 'muse']],
  ['mistral', ['mistral', 'mixtral', 'codestral', 'devstral']],
  ['xai', ['grok']],
];

export function modelGroupKey(modelId, provider = '') {
  const vendor = String(provider || '').toLowerCase();
  if (VENDOR_TO_GROUP[vendor]) return VENDOR_TO_GROUP[vendor];
  const raw = String(modelId || '').toLowerCase();
  const id = raw.replace(/^(coding-|cc-|azure-|ahm-|aihubmix-|alicloud-|deepinfra-|nvidia-)/, '');
  for (const [group, prefixes] of PREFIX_RULES) {
    if (
      prefixes.some(
        (p) =>
          id === p ||
          id.startsWith(`${p}-`) ||
          id.startsWith(`${p}.`) ||
          id.startsWith(`${p}/`) ||
          (p === 'hy' && /^hy\d/.test(id)) ||
          (p.length > 3 && id.startsWith(p))
      )
    ) {
      return group;
    }
  }
  return 'other';
}

export function modelGroupName(groupKey) {
  return GROUP_BY_NAME.get(groupKey) || GROUP_BY_NAME.get('other');
}

export function isKnownGroup(groupKey) {
  return !groupKey || GROUP_BY_NAME.has(String(groupKey));
}

export function modelBelongsToGroup(model, groupKey) {
  if (!groupKey) return true;
  return modelGroupKey(model.model, model.provider) === groupKey;
}
