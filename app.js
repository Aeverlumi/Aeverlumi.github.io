'use strict';

const $ = (id) => document.getElementById(id);
const router = 'https://openrouter.ai/api/v1';
const gateway = document.body.dataset.gateway;
const models = [
  ['openrouter/free', 'Free Models Router', 'OpenRouter', 'OR', 'chat'],
  ['openai/gpt-4o-mini', 'GPT-4o mini', 'OpenAI', 'OA', 'chat'],
  ['deepseek/deepseek-chat', 'DeepSeek V3', 'DeepSeek', 'DS', 'chat'],
  ['google/gemini-2.5-flash-image', 'Nano Banana', 'Google', 'G', 'image'],
  ['google/gemini-3.1-flash-image', 'Nano Banana 2', 'Google', 'G', 'image'],
  ['bytedance-seed/seedream-4.5', 'Seedream 4.5', 'ByteDance', 'BD', 'image'],
];
const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 4 });
const prices = new Map();
const imageModalities = new Map([['bytedance-seed/seedream-4.5', ['image']]]);
const dialog = $('connect-dialog');
const mode = $('mode');
const model = $('model');
const prompt = $('prompt');
const result = $('result');
let filter = 'all';
let connection;
let pending;
let history = [];
let historyModel;
let lastReply = '';

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function price(value) {
  if (value == null || value === '' || !Number.isFinite(Number(value)) || Number(value) < 0) return '—';
  return Number(value) ? currency.format(Number(value) * 1e6) : '免费';
}

function renderModels() {
  const term = $('search').value.trim().toLowerCase();
  const rows = models.filter(([id, name, provider, , type]) => (filter === 'all' || filter === type)
    && [id, name, provider].some((value) => value.toLowerCase().includes(term)));
  $('model-rows').replaceChildren(...rows.map(([id, name, provider, glyph, type]) => {
    const costs = prices.get(id);
    const row = element('tr');
    row.setAttribute('role', 'row');
    const identity = element('td');
    const layout = element('div', 'model-entry');
    const mark = element('span', 'model-mark', glyph);
    mark.dataset.provider = provider;
    mark.setAttribute('aria-hidden', 'true');
    const heading = element('div');
    heading.append(element('span', 'model-name', name), element('code', 'model-id', id));
    layout.append(mark, heading);
    identity.append(layout);
    const ability = element('td');
    ability.append(element('span', 'tag ' + type, type === 'image' ? '绘图' : '对话'));
    const input = element('td', 'price', price(costs?.prompt));
    input.dataset.label = '输入 / 1M token';
    const output = element('td', 'price', price(type === 'image' ? costs?.image_output : costs?.completion));
    output.dataset.label = '输出 / 1M token';
    if (input.textContent === '免费') input.classList.add('free');
    if (output.textContent === '免费') output.classList.add('free');
    if (type === 'image') output.append(element('div', 'price-caption', '图像 token'));
    const action = element('td');
    const button = element('button', 'try-model', '试用');
    button.type = 'button';
    const arrow = element('span', null, '↗');
    arrow.setAttribute('aria-hidden', 'true');
    button.append(arrow);
    button.setAttribute('aria-label', '试用 ' + name);
    button.addEventListener('click', () => {
      setMode(type, id);
      location.hash = 'playground';
      route();
      prompt.focus();
    });
    action.append(button);
    row.append(identity, ability, input, output, action);
    Array.from(row.cells, (cell) => cell.setAttribute('role', 'cell'));
    return row;
  }));
  $('empty-models').hidden = rows.length !== 0;
  $('model-count').textContent = rows.length + ' 个模型';
}

async function request(url, { key, payload, signal } = {}) {
  const headers = { Accept: 'application/json' };
  if (key) headers.Authorization = 'Bearer ' + key;
  if (payload) headers['Content-Type'] = 'application/json';
  const response = await fetch(url, {
    method: payload ? 'POST' : 'GET', headers, signal, redirect: 'error', credentials: 'omit',
    body: payload ? JSON.stringify(payload) : undefined,
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || data?.error) {
    const message = data?.error?.message;
    throw new Error((response.ok ? '模型返回错误' : 'HTTP ' + response.status) + (typeof message === 'string' ? ' · ' + message.slice(0, 300) : ''));
  }
  if (!data) throw new Error('服务器没有返回 JSON，请核对 API 地址。');
  return data;
}

async function loadPrices() {
  try {
    const feeds = await Promise.allSettled(['', '?output_modalities=image'].map((query) =>
      request(router + '/models' + query, { signal: AbortSignal.timeout(8000) })));
    for (const feed of feeds) {
      if (feed.status !== 'fulfilled' || !Array.isArray(feed.value.data)) continue;
      for (const entry of feed.value.data) {
        prices.set(entry.id, entry.pricing);
        const outputs = entry.architecture?.output_modalities;
        if (outputs?.includes('image')) imageModalities.set(entry.id, outputs.includes('text') ? ['image', 'text'] : ['image']);
      }
    }
    if (!prices.size) throw new Error('Pricing unavailable');
    renderModels();
  } catch {
    $('catalog-note').textContent = '暂时无法获取实时价格。请在供应商页面确认费用。';
  }
}

function route() {
  const id = location.hash.slice(1);
  const active = ['models', 'playground', 'api'].includes(id) ? id : 'models';
  document.querySelectorAll('.view').forEach((node) => { node.hidden = node.id !== active; });
  document.querySelectorAll('[data-nav]').forEach((node) => {
    if (node.dataset.nav === active) node.setAttribute('aria-current', 'page');
    else node.removeAttribute('aria-current');
  });
}

function setMode(type, id) {
  mode.value = type;
  const ids = connection?.provider === 'new-api' ? connection.models : models.filter((row) => row[4] === type).map((row) => row[0]);
  $('model-options').replaceChildren(...ids.map((value) => {
    const option = element('option');
    option.value = value;
    return option;
  }));
  model.value = id ?? ids[0] ?? '';
  prompt.placeholder = type === 'image' ? '描述你想生成的画面' : '输入你的问题';
  updateExample();
}

function normalizeEndpoint(value) {
  const url = new URL(value.trim());
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
    throw new Error('请输入不带用户名、查询参数或片段的 HTTPS API 地址。');
  }
  const segments = url.pathname.split('/').filter(Boolean);
  if (segments.at(-1) !== 'v1') segments.push('v1');
  return url.origin + '/' + segments.join('/');
}

function updateExample() {
  const base = connection?.base ?? (gateway ? normalizeEndpoint(gateway) : router);
  const body = JSON.stringify({ model: model.value || 'openrouter/free', messages: [{ role: 'user', content: '你好' }] });
  $('example').textContent = ['POST ' + base + '/chat/completions', 'Authorization: Bearer YOUR_API_KEY', 'Content-Type: application/json', '', body].join(String.fromCharCode(10));
}

function updateConnection(id) {
  $('connection').toggleAttribute('data-connected', Boolean(connection));
  $('connection-label').textContent = connection ? '已连接' : '连接 API';
  $('disconnect').hidden = !connection;
  setMode(mode.value, id);
}

function toggleProvider() {
  const custom = $('provider').value === 'new-api';
  $('endpoint-field').hidden = !custom;
  $('endpoint').required = custom;
  $('endpoint').disabled = !custom;
  $('key-link').hidden = custom;
}

function openConnection() {
  $('connect-status').hidden = true;
  if (connection || gateway) {
    $('provider').value = connection?.provider ?? 'new-api';
    $('endpoint').value = connection?.base ?? gateway;
  }
  toggleProvider();
  dialog.showModal();
}

function errorText(error, key) {
  if (error.name === 'TimeoutError') return '请求超时。请稍后重试。';
  if (error instanceof TypeError) return '连接失败。请核对 HTTPS 地址和网关的跨域设置。';
  return error.message.replaceAll(key, '[API Key]');
}

async function connect(event) {
  event.preventDefault();
  const status = $('connect-status');
  const button = $('connect-submit');
  const key = $('key').value.trim();
  const provider = $('provider').value;
  status.hidden = false;
  status.classList.remove('error');
  status.textContent = '正在验证…';
  button.disabled = true;
  try {
    if (!key) throw new Error('请输入 API Key。');
    const base = provider === 'openrouter' ? router : normalizeEndpoint($('endpoint').value);
    const data = await request(base + (provider === 'openrouter' ? '/key' : '/models'), { key, signal: AbortSignal.timeout(12000) });
    if (!dialog.open) return;
    if (provider === 'new-api' && !Array.isArray(data.data)) throw new Error('模型列表格式不兼容。');
    const ids = provider === 'new-api' ? data.data.map((item) => item?.id).filter((id) => typeof id === 'string') : [];
    const selected = model.value;
    resetOutput();
    connection = { provider, base, key, models: [...new Set(ids)] };
    updateConnection(provider === 'openrouter' || ids.includes(selected) ? selected || undefined : undefined);
    dialog.close();
  } catch (error) {
    status.classList.add('error');
    status.textContent = key ? errorText(error, key) : error.message;
  } finally {
    button.disabled = false;
  }
}

function resetOutput() {
  pending?.abort();
  history = [];
  historyModel = undefined;
  lastReply = '';
  $('copy-result').hidden = true;
  result.replaceChildren(element('p', 'quiet', '运行后在这里查看结果。'));
}

function imageSource(value) {
  if (typeof value !== 'string') return undefined;
  if (/^data:image[\/](?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(value)) return value;
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && !url.username && !url.password) return url.href;
  } catch {
    return undefined;
  }
}

function showImages(urls) {
  const usable = urls.map(imageSource).filter(Boolean);
  if (!usable.length) throw new Error('模型没有返回可显示的图片。请确认所选渠道支持绘图。');
  result.replaceChildren(...usable.map((url, index) => {
    const figure = element('figure', 'image-result');
    const image = element('img');
    image.src = url;
    image.alt = '生成图片 ' + (index + 1);
    const link = element('a', 'button small secondary', url.startsWith('data:') ? '下载图片' : '打开原图 ↗');
    link.href = url;
    if (url.startsWith('data:')) link.download = 'aever-' + (index + 1) + '.' + url.slice(11).split(';', 1)[0];
    else {
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
    }
    image.addEventListener('error', () => { image.replaceWith(element('p', 'error', '图片加载失败。')); });
    figure.append(image, link);
    return figure;
  }));
}

async function run(event) {
  event.preventDefault();
  if (pending) return;
  if (!connection) {
    openConnection();
    return;
  }
  const question = prompt.value.trim();
  const selected = model.value.trim();
  if (!question || !selected) {
    result.replaceChildren(element('p', 'error', '请填写模型 ID 和提示词。'));
    return;
  }
  const active = connection;
  const task = mode.value;
  const controller = new AbortController();
  const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(120000)]);
  pending = controller;
  $('run').disabled = true;
  $('stop').hidden = false;
  $('copy-result').hidden = true;
  result.replaceChildren(element('p', 'quiet', '模型正在处理…'));
  try {
    if (task === 'image') {
      const isRouter = active.provider === 'openrouter';
      const path = isRouter ? '/chat/completions' : '/images/generations';
      const payload = isRouter
        ? { model: selected, messages: [{ role: 'user', content: question }], modalities: imageModalities.get(selected) ?? ['image', 'text'], stream: false }
        : { model: selected, prompt: question, n: 1 };
      const data = await request(active.base + path, { key: active.key, payload, signal });
      if (controller.signal.aborted) return;
      const urls = isRouter
        ? data.choices?.[0]?.message?.images?.map((item) => item.image_url?.url)
        : data.data?.map((item) => item.url ?? (item.b64_json ? 'data:image/png;base64,' + item.b64_json : undefined));
      showImages(urls ?? []);
      return;
    }
    const messages = [...(historyModel === selected ? history.slice(-12) : []), { role: 'user', content: question }];
    const data = await request(active.base + '/chat/completions', {
      key: active.key, payload: { model: selected, messages, stream: false }, signal,
    });
    if (controller.signal.aborted) return;
    const reply = data.choices?.[0]?.message?.content;
    if (typeof reply !== 'string' || !reply.trim()) throw new Error('模型没有返回文本内容。');
    history = [...messages, { role: 'assistant', content: reply }];
    historyModel = selected;
    lastReply = reply;
    result.replaceChildren(element('div', 'result-text', reply));
    $('copy-result').hidden = false;
  } catch (error) {
    if (connection !== active) return;
    result.replaceChildren(element('p', 'error', controller.signal.aborted ? '请求已停止。' : errorText(error, active.key)));
  } finally {
    pending = undefined;
    $('run').disabled = false;
    $('stop').hidden = true;
  }
}

async function copy(id, value) {
  const button = $(id);
  try {
    await navigator.clipboard.writeText(value);
    button.textContent = '已复制';
  } catch {
    button.textContent = '请手动复制';
  }
  setTimeout(() => { button.textContent = '复制'; }, 1600);
}

window.addEventListener('hashchange', route);
$('search').addEventListener('input', renderModels);
document.querySelectorAll('[data-filter]').forEach((item, _, filters) => {
  item.addEventListener('click', () => {
    filter = item.dataset.filter;
    filters.forEach((button) => button.setAttribute('aria-pressed', String(button === item)));
    renderModels();
  });
});
mode.addEventListener('change', () => setMode(mode.value));
model.addEventListener('input', updateExample);
$('connection').addEventListener('click', openConnection);
$('provider').addEventListener('change', toggleProvider);
$('connect-form').addEventListener('submit', connect);
$('close-dialog').addEventListener('click', () => dialog.close());
dialog.addEventListener('close', () => { $('key').value = ''; });
$('disconnect').addEventListener('click', () => {
  connection = undefined;
  resetOutput();
  updateConnection();
  dialog.close();
});
$('play-form').addEventListener('submit', run);
$('stop').addEventListener('click', () => pending?.abort());
$('clear-result').addEventListener('click', () => {
  if (!pending) resetOutput();
});
$('copy-example').addEventListener('click', () => copy('copy-example', $('example').textContent));
$('copy-result').addEventListener('click', () => copy('copy-result', lastReply));

if (gateway) {
  const link = $('gateway-link');
  link.href = new URL(gateway).origin;
  link.hidden = false;
  $('gateway-status').textContent = 'Aever Lab 的 New API 网关 · ' + normalizeEndpoint(gateway);
}

route();
updateConnection();
renderModels();
void loadPrices();
