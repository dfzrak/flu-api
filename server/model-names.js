const VENDOR_CN = {
  deepseek: '深度求索',
  google: '谷歌',
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  alibaba: '阿里',
  zhipu: '智谱',
  minimax: 'MiniMax',
  moonshot: '月之暗面',
  baidu: '百度',
  tencent: '腾讯',
  xiaomi: '小米',
  meta: 'Meta',
  mistral: 'Mistral',
  xai: 'xAI',
  bytedance: '字节跳动',
  'prime-intellect': 'Prime Intellect',
  nvidia: '英伟达',
  microsoft: '微软',
};

const BRAND_PREFIX = [
  [/^DeepSeek\b/i, 'DeepSeek'],
  [/^Gemini\b/i, '谷歌 Gemini'],
  [/^GPT\b/i, 'GPT'],
  [/^Claude\b/i, 'Claude'],
  [/^Qwen/i, '通义千问'],
  [/^GLM\b/i, '智谱 GLM'],
  [/^Kimi\b/i, 'Kimi'],
  [/^MiniMax\b/i, 'MiniMax'],
  [/^Doubao\b/i, '豆包'],
  [/^ERNIE\b/i, '文心'],
  [/^Hunyuan\b/i, '腾讯混元'],
  [/^Hy\d/i, '腾讯混元'],
  [/^MiMo\b/i, '小米 MiMo'],
  [/^Step\b/i, '阶跃 Step'],
  [/^Grok\b/i, 'Grok'],
  [/^Mistral\b/i, 'Mistral'],
  [/^Llama\b/i, 'Llama'],
  [/^Coding\b/i, '编程'],
  [/^Auto$/i, '自动路由'],
];

const SUFFIX_CN = [
  [/\bFlash\b/gi, '极速版'],
  [/\bTurbo\b/gi, '增强版'],
  [/\bMini\b/gi, '迷你版'],
  [/\bLite\b/gi, '轻量版'],
  [/\bMax\b/gi, '旗舰版'],
  [/\bUltra\b/gi, '旗舰版'],
  [/\bPlus\b/gi, '增强版'],
  [/\bPrime\b/gi, '尊享版'],
  [/\bFast\b/gi, '快速版'],
  [/\bHighspeed\b/gi, '高速版'],
  [/\bUltraspeed\b/gi, '超高速版'],
  [/\bPreview\b/gi, '预览版'],
  [/\bExp\b/gi, '实验版'],
  [/\bThinking\b/gi, '思考版'],
  [/\bReasoner\b/gi, '推理版'],
  [/\bVision\b/gi, '视觉版'],
  [/\bCoder\b/gi, '代码版'],
  [/\bCode\b/gi, '代码版'],
  [/\bInstruct\b/gi, '指令版'],
  [/\bChat\b/gi, '对话版'],
  [/\bDistill\b/gi, '蒸馏版'],
  [/\bSpeciale\b/gi, '特别版'],
  [/\bPro\b/gi, '专业版'],
];

const FEATURE_CN = {
  thinking: '深度思考',
  tools: '工具调用',
  function_calling: '函数调用',
  web: '联网搜索',
  deepsearch: '深度搜索',
  long_context: '长上下文',
  structured_outputs: '结构化输出',
};

const MODALITY_CN = {
  text: '文本',
  image: '图像',
  audio: '音频',
  video: '视频',
  pdf: 'PDF',
};

function inferVendorFromId(modelId) {
  const id = String(modelId || '').toLowerCase();
  if (id.startsWith('deepseek')) return 'deepseek';
  if (id.startsWith('gemini')) return 'google';
  if (id.startsWith('gpt')) return 'openai';
  if (id.startsWith('claude')) return 'anthropic';
  if (id.startsWith('qwen')) return 'alibaba';
  if (id.startsWith('glm')) return 'zhipu';
  if (id.startsWith('kimi') || id.startsWith('moonshot')) return 'moonshot';
  if (id.startsWith('minimax')) return 'minimax';
  if (id.startsWith('doubao')) return 'bytedance';
  if (id.startsWith('ernie')) return 'baidu';
  if (id.startsWith('hy') || id.startsWith('hunyuan')) return 'tencent';
  if (id.startsWith('mimo')) return 'xiaomi';
  if (id.startsWith('grok')) return 'xai';
  if (id.startsWith('mistral')) return 'mistral';
  if (id.startsWith('llama')) return 'meta';
  return '';
}

export function chineseModelName(modelName, modelId = '') {
  let name = String(modelName || modelId || '').trim();
  if (!name) return '';
  if (/[\u4e00-\u9fa5]/.test(name)) return name;

  name = name.replace(/\(free\)/gi, '（免费）').replace(/\[free\]/gi, '（免费）');

  for (const [pattern, replacement] of BRAND_PREFIX) {
    if (pattern.test(name)) {
      name = name.replace(pattern, replacement);
      break;
    }
  }
  for (const [pattern, replacement] of SUFFIX_CN) {
    name = name.replace(pattern, replacement);
  }
  return name.replace(/\s+/g, ' ').trim();
}

export function chineseModelDescription(m) {
  const parts = [];
  const vendorCn = VENDOR_CN[m.vendor] || VENDOR_CN[inferVendorFromId(m.model_id)] || '';
  const name = chineseModelName(m.model_name, m.model_id);
  let title = name || m.model_id;
  if (vendorCn && !title.startsWith(vendorCn)) title = `${vendorCn} ${title}`;
  parts.push(title);

  const features = String(m.features || '')
    .split(',')
    .map((f) => FEATURE_CN[f.trim()])
    .filter(Boolean);
  if (features.length) parts.push(`支持${features.join('、')}`);

  const inputs = String(m.input_modalities || '')
    .split(',')
    .map((f) => MODALITY_CN[f.trim()])
    .filter(Boolean);
  if (inputs.length) parts.push(`${inputs.join('、')}输入`);

  const ctx = Number(m.context_length) || 0;
  if (ctx > 0) {
    const wan = ctx / 10000;
    parts.push(`${Number.isInteger(wan) ? wan : wan.toFixed(1)} 万 tokens 上下文`);
  }

  if (m.retire_stage === 'deprecated') parts.push('已公告即将下线');

  return `${parts.join('，')}。`;
}
