const CREDENTIAL_KEY = 'ariadne-web.server-credential';
const API = '/api/v1';
const TASK_ID = /^research_[a-f0-9]{24}$/;

const strings = {
  en: {
    newSession: 'New session', campaigns: 'Campaigns', programs: 'Discovery programs', capabilities: 'Capabilities', sessions: 'Sessions',
    welcomeTitle: 'Ask a biosynthesis question', welcomeBody: 'Start with an organism, compound, enzyme role, or a directory of sequences. AriadneBuddy will preserve the evidence and ask before expensive compute.',
    send: 'Send', back: 'Back to chat', empty: 'No sessions yet', working: 'Working…', failed: 'The request failed. Check the server and model configuration.',
  },
  zh: {
    newSession: '新建会话', campaigns: '研究计划', programs: '研究发现计划', capabilities: '能力', sessions: '会话',
    welcomeTitle: '提出生物合成问题', welcomeBody: '可以从生物体、化合物、酶角色或序列目录开始。AriadneBuddy 会保留证据，并在启动昂贵计算前征求确认。',
    send: '发送', back: '返回对话', empty: '暂无会话', working: '正在处理…', failed: '请求失败。请检查服务与模型配置。',
  },
};

const locale = (() => { try { return localStorage.getItem('ariadne-locale') === 'zh' ? 'zh' : 'en'; } catch { return 'en'; } })();
const copy = strings[locale];
const get = (id) => document.getElementById(id);
const messages = get('messages');
const prompt = get('prompt');
const send = get('send');
const status = get('composer-status');
const frame = get('workspace-frame');
let currentSession = null;
let sending = false;

function credential() {
  try {
    const stored = JSON.parse(localStorage.getItem(CREDENTIAL_KEY));
    if (stored?.version === 1 && typeof stored.credential === 'string' && stored.expiresAt > Date.now()) return stored.credential;
  } catch { /* A launch link can still authenticate the page. */ }
  return new URLSearchParams(location.hash.slice(1)).get('token');
}

const token = credential();
if (token) {
  try { localStorage.setItem(CREDENTIAL_KEY, JSON.stringify({ version: 1, credential: token, expiresAt: Date.now() + 7 * 24 * 60 * 60 * 1000 })); } catch { /* Storage may be disabled. */ }
  history.replaceState(history.state, '', location.pathname + location.search);
}

async function api(path, body) {
  const response = await fetch(`${API}${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { Accept: 'application/json', Authorization: `Bearer ${token ?? ''}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new Error(payload?.error ?? payload?.message ?? `HTTP ${String(response.status)}`);
  return payload;
}

function localize() {
  document.documentElement.lang = locale === 'zh' ? 'zh-CN' : 'en';
  for (const node of document.querySelectorAll('[data-copy]')) node.textContent = copy[node.dataset.copy];
  prompt.placeholder = locale === 'zh' ? '提出研究问题，或添加文件…' : 'Ask a research question or add files…';
}

function toast(message) {
  const node = get('toast');
  node.textContent = message;
  node.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { node.hidden = true; }, 4_000);
}

function message(role, text) {
  const node = document.createElement('div');
  node.className = `message ${role}`;
  node.textContent = text;
  messages.append(node);
  messages.scrollTop = messages.scrollHeight;
  return node;
}

async function refreshSessions() {
  const sessions = await api('/sessions');
  const list = get('session-list');
  list.replaceChildren();
  if (!sessions.length) {
    const empty = document.createElement('div');
    empty.className = 'session-empty';
    empty.textContent = copy.empty;
    list.append(empty);
    return;
  }
  for (const session of sessions) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'session-row';
    button.textContent = session.title || session.id;
    button.dataset.session = session.id;
    if (session.id === currentSession) button.setAttribute('aria-current', 'page');
    button.addEventListener('click', () => openSession(session.id));
    list.append(button);
  }
}

async function createSession() {
  const session = await api('/sessions', {});
  currentSession = session.id;
  messages.replaceChildren();
  get('welcome').hidden = false;
  showChat();
  await refreshSessions();
  prompt.focus();
}

async function openSession(id) {
  const session = await api(`/sessions/${encodeURIComponent(id)}`);
  currentSession = id;
  messages.replaceChildren();
  for (const entry of session.messages ?? []) {
    if (entry.role === 'system') continue;
    if (entry.role === 'tool') message('tool', entry.content);
    else message(entry.role, entry.content);
  }
  get('welcome').hidden = messages.children.length > 0;
  showChat();
  await refreshSessions();
}

function showChat() {
  get('chat-view').hidden = false;
  get('frame-view').hidden = true;
  frame.removeAttribute('src');
  get('open-campaigns').removeAttribute('aria-current');
  get('open-programs').removeAttribute('aria-current');
  get('open-capabilities').removeAttribute('aria-current');
}

function showFrame(url, title, source) {
  get('chat-view').hidden = true;
  get('frame-view').hidden = false;
  get('frame-title').textContent = title;
  frame.src = url;
  frame.dataset.source = source;
  get('open-campaigns').removeAttribute('aria-current');
  get('open-programs').removeAttribute('aria-current');
  get('open-capabilities').removeAttribute('aria-current');
  if (source === 'campaigns') get('open-campaigns').setAttribute('aria-current', 'page');
  if (source === 'programs') get('open-programs').setAttribute('aria-current', 'page');
  if (source === 'capabilities') get('open-capabilities').setAttribute('aria-current', 'page');
}

async function sendPrompt(event) {
  event.preventDefault();
  const text = prompt.value.trim();
  if (!text || sending) return;
  if (currentSession === null) await createSession();
  sending = true;
  send.disabled = true;
  status.textContent = copy.working;
  get('welcome').hidden = true;
  message('user', text);
  prompt.value = '';
  const assistant = message('assistant', '');
  try {
    const response = await fetch(`${API}/sessions/${encodeURIComponent(currentSession)}/messages`, {
      method: 'POST',
      headers: { Accept: 'text/event-stream', Authorization: `Bearer ${token ?? ''}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: text }),
    });
    if (!response.ok || response.body === null) throw new Error(copy.failed);
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const blocks = buffer.split('\n\n');
      buffer = blocks.pop() ?? '';
      for (const block of blocks) {
        const line = block.split(/\r?\n/).find((entry) => entry.startsWith('data: '));
        if (line === undefined) continue;
        const event = JSON.parse(line.slice(6));
        if (event.type === 'assistant.delta') assistant.textContent += event.delta;
        if (event.type === 'tool.call.started') message('tool', `→ ${event.name}`);
        if (event.type === 'error') throw new Error(event.message);
      }
    }
    if (assistant.textContent === '') assistant.textContent = 'Done.';
  } catch (error) {
    assistant.textContent = error instanceof Error ? error.message : copy.failed;
  } finally {
    sending = false;
    send.disabled = false;
    status.textContent = '';
    messages.scrollTop = messages.scrollHeight;
    await refreshSessions();
  }
}

get('new-session').addEventListener('click', createSession);
get('refresh-sessions').addEventListener('click', () => refreshSessions().catch(() => toast(copy.failed)));
get('open-campaigns').addEventListener('click', () => showFrame('/campaigns.html', copy.campaigns, 'campaigns'));
get('open-programs').addEventListener('click', () => showFrame('/programs.html', copy.programs, 'programs'));
get('open-capabilities').addEventListener('click', () => showFrame('/capabilities.html', copy.capabilities, 'capabilities'));
get('close-frame').addEventListener('click', showChat);
get('composer').addEventListener('submit', sendPrompt);
get('mobile-menu').addEventListener('click', () => get('app').classList.toggle('menu-open'));

window.addEventListener('message', (event) => {
  if (event.origin !== location.origin || event.source !== frame.contentWindow) return;
  if (event.data?.type === 'ariadne:close-campaigns' || event.data?.type === 'ariadne:close-programs' || event.data?.type === 'ariadne:close-capabilities') showChat();
  if (event.data?.type === 'ariadne:use-research-prompt' && typeof event.data.prompt === 'string') {
    showChat();
    prompt.value = event.data.prompt;
    prompt.focus();
  }
  if (event.data?.type === 'ariadne:session' && TASK_ID.test(event.data.taskId ?? '')) {
    showFrame(`/research/session?task=${encodeURIComponent(event.data.taskId)}`, 'Research Desk', 'research');
    void refreshSessions();
  }
  if (event.data?.type === 'ariadne:close-session') showChat();
});

localize();
void refreshSessions().catch(() => toast(copy.failed));
const linkedCampaign = new URLSearchParams(location.search).get('campaign');
if (linkedCampaign && /^campaign_[a-f0-9]{24}$/.test(linkedCampaign)) {
  showFrame(`/campaigns.html?campaign=${encodeURIComponent(linkedCampaign)}`, copy.campaigns, 'campaigns');
}
