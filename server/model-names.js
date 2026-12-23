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
  if (id.startsWith('qwen') || id.startsWith('qwen')) return 'alibaba';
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

// 模型名属于固定英文品牌名，不做翻译；仅把简介转成中文。
export function chineseModelDescription(m) {
  const modelName = String(m.model_name || m.model_id || '').replace(/\s*\(free\)/gi, '').replace(/（免费）/g, '').trim();
  const parts = [];
  const vendorKey = m.vendor || inferVendorFromId(m.model_id);
  const vendorCn = VENDOR_CN[vendorKey] || '';
  let title = modelName || m.model_id;
  if (vendorCn && !title.toLowerCase().startsWith(vendorCn.toLowerCase())) {
    title = `${vendorCn} ${title}`;
  }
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

  const maxOutput = Number(m.max_output) || 0;
  if (maxOutput > 0) {
    const wan = maxOutput / 10000;
    parts.push(`最大输出 ${Number.isInteger(wan) ? wan : wan.toFixed(1)} 万 tokens`);
  }

  if (m.retire_stage === 'deprecated') parts.push('已公告即将下线');

  const id = String(m.model_id || m.model || '').toLowerCase();
  let positioning = '通用场景';
  if (id.includes('coding')) positioning = '编程与代码场景';
  else if (/-free$|free/.test(id)) positioning = '低成本入门';
  else if (/preview/.test(id)) positioning = '预览版';
  else if (/reasoner|thinking/.test(id)) positioning = '推理增强';
  else if (/flash|turbo|fast/.test(id)) positioning = '快速响应';
  else if (/pro|max|opus|ultra/.test(id)) positioning = '高质量复杂任务';
  else if (/mini|small|lite/.test(id)) positioning = '轻量低成本';
  parts.push(`定位：${positioning}`);

  return `${parts.join('，')}。`;
}
