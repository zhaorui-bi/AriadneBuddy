const CREDENTIAL_KEY = 'ariadne-web.server-credential';
const LOCALE_KEY = 'ariadne-locale';
const SCHEME_KEY = 'ariadne-web.color-scheme';
const API = '/api/v1';
const TASK_ID = /^research_[a-f0-9]{24}$/;
const CAMPAIGN_ID = /^campaign_[a-f0-9]{24}$/;

const strings = {
  en: {
    newSession: 'New session', campaigns: 'Campaigns', programs: 'Discovery programs', researchDesk: 'Research Desk', capabilities: 'Capabilities',
    sessions: 'Sessions', researchTasks: 'Research tasks',
    welcomeTitle: 'Ask a biosynthesis question', welcomeBody: 'Start with an organism, compound, enzyme role, or a directory of sequences. AriadneBuddy will preserve the evidence and ask before expensive compute.',
    send: 'Send', stop: 'Stop', back: 'Back to chat', empty: 'No sessions yet', noResearch: 'No research tasks yet',
    working: 'Working…', stopped: 'Stopped.', failed: 'The request failed. Check the server and model configuration.',
    renamePrompt: 'Rename session', deleteConfirm: 'Delete this session?', deleted: 'Session deleted.',
    reasoning: 'Reasoning', running: 'running', done: 'ok', error: 'error', copy: 'Copy', copied: 'Copied',
    placeholder: 'Ask a research question (Enter to send, Shift+Enter for newline)…',
  },
  zh: {
    newSession: '新建会话', campaigns: '研究计划', programs: '研究发现计划', researchDesk: '研究工作台', capabilities: '能力',
    sessions: '会话', researchTasks: '研究任务',
    welcomeTitle: '提出生物合成问题', welcomeBody: '可以从生物体、化合物、酶角色或序列目录开始。AriadneBuddy 会保留证据，并在启动昂贵计算前征求确认。',
    send: '发送', stop: '停止', back: '返回对话', empty: '暂无会话', noResearch: '暂无研究任务',
    working: '正在处理…', stopped: '已停止生成。', failed: '请求失败。请检查服务与模型配置。',
    renamePrompt: '重命名会话', deleteConfirm: '确定删除该会话吗？', deleted: '会话已删除。',
    reasoning: '思考过程', running: '运行中', done: '完成', error: '错误', copy: '复制', copied: '已复制',
    placeholder: '提出研究问题（Enter 发送，Shift+Enter 换行）…',
  },
};

let locale = (() => { try { return localStorage.getItem(LOCALE_KEY) === 'zh' ? 'zh' : 'en'; } catch { return 'en'; } })();
let copy = strings[locale];
const get = (id) => document.getElementById(id);
const messages = get('messages');
const prompt = get('prompt');
const send = get('send');
const stop = get('stop');
const status = get('composer-status');
const frame = get('workspace-frame');
const modelSelect = get('model-select');
let currentSession = null;
let currentResearchTask = null;
let sending = false;
let activeAbort = null;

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

async function api(path, body, method) {
  const resolvedMethod = method ?? (body === undefined ? 'GET' : 'POST');
  const response = await fetch(`${API}${path}`, {
    method: resolvedMethod,
    headers: { Accept: 'application/json', Authorization: `Bearer ${token ?? ''}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new Error(payload?.error ?? payload?.message ?? `HTTP ${String(response.status)}`);
  return payload;
}

function updateSchemeButton() {
  const scheme = document.documentElement.dataset.colorScheme === 'dark' ? 'dark' : 'light';
  get('toggle-scheme').textContent = scheme === 'dark' ? '☾' : '☀';
}

function localize() {
  copy = strings[locale];
  document.documentElement.lang = locale === 'zh' ? 'zh-CN' : 'en';
  for (const node of document.querySelectorAll('[data-copy]')) {
    if (copy[node.dataset.copy] !== undefined) node.textContent = copy[node.dataset.copy];
  }
  prompt.placeholder = copy.placeholder;
  get('toggle-locale').textContent = locale === 'zh' ? 'EN' : '中文';
  updateSchemeButton();
}

function toast(message) {
  const node = get('toast');
  node.textContent = message;
  node.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { node.hidden = true; }, 4_000);
}

function isSafeUrl(url) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch { return false; }
}

function appendInline(parent, text) {
  const pattern = /(\*\*[^*\n]+?\*\*|`[^`\n]+?`|\*[^*\n]+?\*|\[[^\]]+\]\([^)\s]+\))/g;
  let lastIndex = 0;
  for (const match of text.matchAll(pattern)) {
    const index = match.index ?? 0;
    if (index > lastIndex) parent.append(document.createTextNode(text.slice(lastIndex, index)));
    const tokenText = match[0];
    if (tokenText.startsWith('**') && tokenText.endsWith('**')) {
      const strong = document.createElement('strong');
      strong.textContent = tokenText.slice(2, -2);
      parent.append(strong);
    } else if (tokenText.startsWith('`') && tokenText.endsWith('`')) {
      const code = document.createElement('code');
      code.textContent = tokenText.slice(1, -1);
      parent.append(code);
    } else if (tokenText.startsWith('*') && tokenText.endsWith('*')) {
      const em = document.createElement('em');
      em.textContent = tokenText.slice(1, -1);
      parent.append(em);
    } else if (tokenText.startsWith('[')) {
      const parsed = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(tokenText);
      if (parsed && isSafeUrl(parsed[2])) {
        const link = document.createElement('a');
        link.href = parsed[2];
        link.textContent = parsed[1];
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        parent.append(link);
      } else {
        parent.append(document.createTextNode(tokenText));
      }
    }
    lastIndex = index + tokenText.length;
  }
  if (lastIndex < text.length) parent.append(document.createTextNode(text.slice(lastIndex)));
}

function splitTableRow(line) {
  return line.trim().replace(/^\||\|$/g, '').split('|').map((cell) => cell.trim());
}

function isTableSeparator(line) {
  const trimmed = line.trim();
  if (!trimmed.includes('|')) return false;
  const cells = splitTableRow(trimmed);
  return cells.length > 0 && cells.every((cell) => /^:?-{3,}:?$/.test(cell));
}

function renderMarkdown(container, markdown) {
  container.replaceChildren();
  const lines = String(markdown ?? '').replace(/\r\n/g, '\n').split('\n');
  let index = 0;

  while (index < lines.length) {
    const line = lines[index];
    if (line.trim() === '') { index += 1; continue; }

    const fence = /^```([a-zA-Z0-9_+-]*)\s*$/.exec(line.trim());
    if (fence) {
      const lang = fence[1] || 'text';
      const codeLines = [];
      index += 1;
      while (index < lines.length && !lines[index].trim().startsWith('```')) {
        codeLines.push(lines[index]);
        index += 1;
      }
      if (index < lines.length) index += 1;
      const codeText = codeLines.join('\n');
      const wrap = document.createElement('div');
      wrap.className = 'md-code-block';
      const head = document.createElement('div');
      head.className = 'md-code-head';
      const label = document.createElement('span');
      label.textContent = lang;
      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'md-code-copy';
      copyBtn.textContent = copy.copy;
      copyBtn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(codeText);
          copyBtn.textContent = copy.copied;
          setTimeout(() => { copyBtn.textContent = copy.copy; }, 1_500);
        } catch { /* Clipboard may be unavailable. */ }
      });
      head.append(label, copyBtn);
      const pre = document.createElement('pre');
      const code = document.createElement('code');
      code.textContent = codeText;
      pre.append(code);
      wrap.append(head, pre);
      container.append(wrap);
      continue;
    }

    const heading = /^(#{1,4})\s+(.+)$/.exec(line);
    if (heading) {
      const h = document.createElement(`h${String(heading[1].length)}`);
      appendInline(h, heading[2]);
      container.append(h);
      index += 1;
      continue;
    }

    if (/^(\*{3,}|-{3,}|_{3,})$/.test(line.trim())) {
      container.append(document.createElement('hr'));
      index += 1;
      continue;
    }

    if (line.includes('|') && index + 1 < lines.length && isTableSeparator(lines[index + 1])) {
      const headers = splitTableRow(line);
      index += 2;
      const rows = [];
      while (index < lines.length && lines[index].includes('|') && lines[index].trim() !== '') {
        rows.push(splitTableRow(lines[index]));
        index += 1;
      }
      const wrap = document.createElement('div');
      wrap.className = 'md-table-wrap';
      const table = document.createElement('table');
      table.className = 'md-table';
      const thead = document.createElement('thead');
      const hr = document.createElement('tr');
      for (const cell of headers) {
        const th = document.createElement('th');
        appendInline(th, cell);
        hr.append(th);
      }
      thead.append(hr);
      const tbody = document.createElement('tbody');
      for (const cells of rows) {
        const tr = document.createElement('tr');
        for (let col = 0; col < headers.length; col += 1) {
          const td = document.createElement('td');
          appendInline(td, cells[col] ?? '');
          tr.append(td);
        }
        tbody.append(tr);
      }
      table.append(thead, tbody);
      wrap.append(table);
      container.append(wrap);
      continue;
    }

    if (line.startsWith('>')) {
      const quoteLines = [];
      while (index < lines.length && lines[index].startsWith('>')) {
        quoteLines.push(lines[index].replace(/^>\s?/, ''));
        index += 1;
      }
      const bq = document.createElement('blockquote');
      appendInline(bq, quoteLines.join('\n'));
      container.append(bq);
      continue;
    }

    if (/^\s*[-*+]\s+/.test(line)) {
      const ul = document.createElement('ul');
      while (index < lines.length && /^\s*[-*+]\s+/.test(lines[index])) {
        const li = document.createElement('li');
        appendInline(li, lines[index].replace(/^\s*[-*+]\s+/, ''));
        ul.append(li);
        index += 1;
      }
      container.append(ul);
      continue;
    }

    if (/^\s*\d+\.\s+/.test(line)) {
      const ol = document.createElement('ol');
      while (index < lines.length && /^\s*\d+\.\s+/.test(lines[index])) {
        const li = document.createElement('li');
        appendInline(li, lines[index].replace(/^\s*\d+\.\s+/, ''));
        ol.append(li);
        index += 1;
      }
      container.append(ol);
      continue;
    }

    const paraLines = [];
    while (
      index < lines.length
      && lines[index].trim() !== ''
      && !/^```/.test(lines[index].trim())
      && !/^#{1,4}\s+/.test(lines[index])
      && !lines[index].startsWith('>')
      && !/^\s*[-*+]\s+/.test(lines[index])
      && !/^\s*\d+\.\s+/.test(lines[index])
      && !(lines[index].includes('|') && index + 1 < lines.length && isTableSeparator(lines[index + 1]))
    ) {
      paraLines.push(lines[index]);
      index += 1;
    }
    const p = document.createElement('p');
    appendInline(p, paraLines.join('\n'));
    container.append(p);
  }
}

function createMessageNode(role, text = '') {
  const node = document.createElement('div');
  node.className = `message ${role}`;
  if (role === 'assistant') renderMarkdown(node, text);
  else node.textContent = text;
  messages.append(node);
  messages.scrollTop = messages.scrollHeight;
  return node;
}

function createThinkingCard() {
  const details = document.createElement('details');
  details.className = 'thinking-card';
  const summary = document.createElement('summary');
  summary.textContent = copy.reasoning;
  const pre = document.createElement('pre');
  details.append(summary, pre);
  messages.append(details);
  return { details, pre };
}

function createToolCard(name, state = 'running', output = '') {
  const details = document.createElement('details');
  details.className = 'tool-card';
  const summary = document.createElement('summary');
  const title = document.createElement('span');
  title.className = 'tool-card-name';
  title.textContent = `→ ${name}`;
  const badge = document.createElement('span');
  badge.className = 'tool-card-status';
  badge.dataset.state = state;
  badge.textContent = state === 'running' ? copy.running : state === 'error' ? copy.error : copy.done;
  summary.append(title, badge);
  const pre = document.createElement('pre');
  pre.textContent = output;
  pre.hidden = output === '';
  details.append(summary, pre);
  messages.append(details);
  messages.scrollTop = messages.scrollHeight;
  return { details, badge, pre };
}

async function loadMeta() {
  try {
    const meta = await api('/meta');
    if (meta.workspace?.name) get('workspace-name').textContent = meta.workspace.name;
    if (meta.version) get('app-version').textContent = meta.version;
    modelSelect.replaceChildren();
    const models = Array.isArray(meta.models) ? meta.models : [];
    if (models.length > 0) {
      for (const model of models) {
        const option = document.createElement('option');
        option.value = model.alias;
        option.textContent = model.displayName || model.alias;
        if (model.alias === meta.defaultModel) option.selected = true;
        modelSelect.append(option);
      }
      modelSelect.hidden = false;
    }
  } catch { /* Keep default workspace metadata. */ }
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
    const rowWrap = document.createElement('div');
    rowWrap.className = 'session-item';
    if (session.id === currentSession) rowWrap.dataset.active = 'true';

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'session-row';
    button.textContent = session.title || session.id;
    button.dataset.session = session.id;
    if (session.id === currentSession) button.setAttribute('aria-current', 'page');
    button.addEventListener('click', () => openSession(session.id));

    const actions = document.createElement('div');
    actions.className = 'session-row-actions';
    const renameBtn = document.createElement('button');
    renameBtn.type = 'button';
    renameBtn.className = 'icon-button';
    renameBtn.textContent = '✎';
    renameBtn.title = copy.renamePrompt;
    renameBtn.ariaLabel = copy.renamePrompt;
    renameBtn.addEventListener('click', async (event) => {
      event.stopPropagation();
      const nextTitle = window.prompt(copy.renamePrompt, session.title || '');
      if (!nextTitle || !nextTitle.trim()) return;
      try {
        await api(`/sessions/${encodeURIComponent(session.id)}`, { title: nextTitle.trim() }, 'PATCH');
        await refreshSessions();
      } catch (error) { toast(error.message); }
    });
    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className = 'icon-button';
    deleteBtn.textContent = '×';
    deleteBtn.title = copy.deleteConfirm;
    deleteBtn.ariaLabel = copy.deleteConfirm;
    deleteBtn.addEventListener('click', async (event) => {
      event.stopPropagation();
      if (!window.confirm(copy.deleteConfirm)) return;
      try {
        await api(`/sessions/${encodeURIComponent(session.id)}`, undefined, 'DELETE');
        if (currentSession === session.id) {
          currentSession = null;
          messages.replaceChildren();
          get('welcome').hidden = false;
        }
        toast(copy.deleted);
        await refreshSessions();
      } catch (error) { toast(error.message); }
    });
    actions.append(renameBtn, deleteBtn);
    rowWrap.append(button, actions);
    list.append(rowWrap);
  }
}

async function refreshResearchTasks() {
  const list = get('research-list');
  try {
    const payload = await api('/ariadne/research');
    const tasks = Array.isArray(payload?.tasks) ? payload.tasks : [];
    list.replaceChildren();
    if (tasks.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'session-empty';
      empty.textContent = copy.noResearch;
      list.append(empty);
      return;
    }
    for (const task of tasks.slice(0, 12)) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'research-row';
      if (task.id === currentResearchTask) button.setAttribute('aria-current', 'page');
      const title = document.createElement('span');
      title.className = 'research-row-title';
      title.textContent = task.objective || task.id;
      const meta = document.createElement('span');
      meta.className = 'research-row-meta';
      if (task.workflow === 'afpk-ks') {
        const badge = document.createElement('span');
        badge.className = 'research-badge';
        badge.textContent = 'AFPK';
        meta.append(badge);
      }
      const detail = document.createElement('span');
      detail.textContent = `${task.stage} · ${task.status}`;
      meta.append(detail);
      button.append(title, meta);
      button.addEventListener('click', () => {
        currentResearchTask = task.id;
        showFrame(`/research/session?task=${encodeURIComponent(task.id)}`, copy.researchDesk, 'research');
        void refreshResearchTasks();
      });
      list.append(button);
    }
  } catch { /* Research list is optional if backend unavailable. */ }
}

async function createSession() {
  const selectedModel = !modelSelect.hidden && modelSelect.value ? modelSelect.value : undefined;
  const session = await api('/sessions', selectedModel ? { model: selectedModel } : {});
  currentSession = session.id;
  currentResearchTask = null;
  messages.replaceChildren();
  get('welcome').hidden = false;
  showChat();
  await refreshSessions();
  prompt.focus();
}

async function openSession(id) {
  const session = await api(`/sessions/${encodeURIComponent(id)}`);
  currentSession = id;
  currentResearchTask = null;
  if (!modelSelect.hidden && session.model) modelSelect.value = session.model;
  messages.replaceChildren();
  const toolNamesById = new Map();
  for (const entry of session.messages ?? []) {
    if (entry.role === 'system') continue;
    if (entry.role === 'assistant') {
      if (entry.content) createMessageNode('assistant', entry.content);
      for (const call of entry.tool_calls ?? []) {
        toolNamesById.set(call.id, call.name);
      }
    } else if (entry.role === 'tool') {
      const toolName = toolNamesById.get(entry.tool_call_id) ?? 'tool';
      const isErr = String(entry.content ?? '').startsWith('Tool error:');
      createToolCard(toolName, isErr ? 'error' : 'ok', entry.content ?? '');
    } else {
      createMessageNode(entry.role, entry.content);
    }
  }
  get('welcome').hidden = messages.children.length > 0;
  showChat();
  await refreshSessions();
  get('app').classList.remove('menu-open');
}

function clearNavCurrent() {
  for (const id of ['open-campaigns', 'open-programs', 'open-desk', 'open-capabilities']) {
    get(id)?.removeAttribute('aria-current');
  }
}

function showChat() {
  get('chat-view').hidden = false;
  get('frame-view').hidden = true;
  frame.removeAttribute('src');
  currentResearchTask = null;
  clearNavCurrent();
  get('app').classList.remove('menu-open');
}

function showFrame(url, title, source) {
  get('chat-view').hidden = true;
  get('frame-view').hidden = false;
  get('frame-title').textContent = title;
  frame.src = url;
  frame.dataset.source = source;
  clearNavCurrent();
  if (source === 'campaigns') get('open-campaigns').setAttribute('aria-current', 'page');
  if (source === 'programs') get('open-programs').setAttribute('aria-current', 'page');
  if (source === 'research') get('open-desk').setAttribute('aria-current', 'page');
  if (source === 'capabilities') get('open-capabilities').setAttribute('aria-current', 'page');
  get('app').classList.remove('menu-open');
}

async function stopActiveTurn() {
  if (!sending || !currentSession) return;
  status.textContent = copy.stopped;
  try { await api(`/sessions/${encodeURIComponent(currentSession)}/cancel`, {}); } catch { /* Ignore cancellation races. */ }
  activeAbort?.abort();
}

async function sendPrompt(event) {
  event.preventDefault();
  const text = prompt.value.trim();
  if (!text || sending) return;
  if (currentSession === null) await createSession();
  sending = true;
  send.disabled = true;
  stop.hidden = false;
  status.textContent = copy.working;
  get('welcome').hidden = true;
  createMessageNode('user', text);
  prompt.value = '';

  let thinkingCard = null;
  let assistantNode = null;
  let assistantText = '';
  const openTools = [];
  activeAbort = new AbortController();

  const ensureAssistant = () => {
    if (assistantNode === null) assistantNode = createMessageNode('assistant', '');
    return assistantNode;
  };

  try {
    const response = await fetch(`${API}/sessions/${encodeURIComponent(currentSession)}/messages`, {
      method: 'POST',
      headers: { Accept: 'text/event-stream', Authorization: `Bearer ${token ?? ''}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: text }),
      signal: activeAbort.signal,
    });
    if (!response.ok || response.body === null) {
      const payload = await response.json().catch(() => null);
      throw new Error(payload?.error ?? copy.failed);
    }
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
        const evt = JSON.parse(line.slice(6));
        if (evt.type === 'thinking.delta') {
          if (thinkingCard === null) thinkingCard = createThinkingCard();
          thinkingCard.pre.textContent += evt.delta;
        } else if (evt.type === 'assistant.delta') {
          assistantText += evt.delta;
          renderMarkdown(ensureAssistant(), assistantText);
          messages.scrollTop = messages.scrollHeight;
        } else if (evt.type === 'tool.call.started') {
          assistantNode = null;
          assistantText = '';
          openTools.push(createToolCard(evt.name, 'running'));
        } else if (evt.type === 'tool.call.completed') {
          const card = openTools.find((item) => item.badge.dataset.state === 'running') ?? createToolCard(evt.name, evt.isError ? 'error' : 'ok');
          const nextState = evt.isError ? 'error' : 'ok';
          card.badge.dataset.state = nextState;
          card.badge.textContent = evt.isError ? copy.error : copy.done;
          if (typeof evt.output === 'string' && evt.output !== '') {
            card.pre.textContent = evt.output;
            card.pre.hidden = false;
          }
          messages.scrollTop = messages.scrollHeight;
        } else if (evt.type === 'turn.ended' && evt.reason === 'cancelled') {
          status.textContent = copy.stopped;
        } else if (evt.type === 'error') {
          throw new Error(evt.message);
        }
      }
    }
    if (assistantText === '' && openTools.length === 0 && !activeAbort.signal.aborted) {
      renderMarkdown(ensureAssistant(), 'Done.');
    }
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      status.textContent = copy.stopped;
    } else {
      renderMarkdown(ensureAssistant(), error instanceof Error ? error.message : copy.failed);
    }
  } finally {
    sending = false;
    activeAbort = null;
    send.disabled = false;
    stop.hidden = true;
    if (status.textContent === copy.working) status.textContent = '';
    messages.scrollTop = messages.scrollHeight;
    await Promise.all([refreshSessions(), refreshResearchTasks()]);
  }
}

get('new-session').addEventListener('click', () => createSession().catch((error) => toast(error.message)));
get('refresh-sessions').addEventListener('click', () => Promise.all([refreshSessions(), refreshResearchTasks()]).catch(() => toast(copy.failed)));
get('open-campaigns').addEventListener('click', () => showFrame('/campaigns.html', copy.campaigns, 'campaigns'));
get('open-programs').addEventListener('click', () => showFrame('/programs.html', copy.programs, 'programs'));
get('open-desk').addEventListener('click', () => showFrame('/research/session', copy.researchDesk, 'research'));
get('open-capabilities').addEventListener('click', () => showFrame('/capabilities.html', copy.capabilities, 'capabilities'));
get('close-frame').addEventListener('click', showChat);
get('composer').addEventListener('submit', sendPrompt);
stop.addEventListener('click', () => void stopActiveTurn());
get('mobile-menu').addEventListener('click', () => get('app').classList.toggle('menu-open'));

prompt.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    get('composer').requestSubmit();
  }
});

modelSelect.addEventListener('change', async () => {
  if (!currentSession || !modelSelect.value) return;
  try {
    await api(`/sessions/${encodeURIComponent(currentSession)}`, { model: modelSelect.value }, 'PATCH');
  } catch (error) { toast(error.message); }
});

get('toggle-locale').addEventListener('click', () => {
  locale = locale === 'zh' ? 'en' : 'zh';
  try { localStorage.setItem(LOCALE_KEY, locale); } catch { /* Storage may be disabled. */ }
  localize();
  void Promise.all([refreshSessions(), refreshResearchTasks()]);
  if (!get('frame-view').hidden && frame.src) frame.contentWindow?.location.reload();
});

get('toggle-scheme').addEventListener('click', () => {
  const next = document.documentElement.dataset.colorScheme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.colorScheme = next;
  try { localStorage.setItem(SCHEME_KEY, next); } catch { /* Storage may be disabled. */ }
  updateSchemeButton();
  if (!get('frame-view').hidden && frame.contentDocument?.documentElement) {
    frame.contentDocument.documentElement.dataset.colorScheme = next;
  }
});

window.addEventListener('message', (event) => {
  if (event.origin !== location.origin || event.source !== frame.contentWindow) return;
  if (event.data?.type === 'ariadne:close-campaigns' || event.data?.type === 'ariadne:close-programs' || event.data?.type === 'ariadne:close-capabilities') showChat();
  if (event.data?.type === 'ariadne:use-research-prompt' && typeof event.data.prompt === 'string') {
    showChat();
    prompt.value = event.data.prompt;
    prompt.focus();
  }
  if (event.data?.type === 'ariadne:session' && TASK_ID.test(event.data.taskId ?? '')) {
    currentResearchTask = event.data.taskId;
    showFrame(`/research/session?task=${encodeURIComponent(event.data.taskId)}`, copy.researchDesk, 'research');
    void Promise.all([refreshSessions(), refreshResearchTasks()]);
  }
  if (event.data?.type === 'ariadne:close-session') showChat();
});

localize();
void Promise.all([loadMeta(), refreshSessions(), refreshResearchTasks()]).catch(() => toast(copy.failed));

const params = new URLSearchParams(location.search);
const linkedCampaign = params.get('campaign');
const linkedResearch = params.get('researchSession');
if (linkedCampaign && CAMPAIGN_ID.test(linkedCampaign)) {
  showFrame(`/campaigns.html?campaign=${encodeURIComponent(linkedCampaign)}`, copy.campaigns, 'campaigns');
} else if (linkedResearch && TASK_ID.test(linkedResearch)) {
  currentResearchTask = linkedResearch;
  showFrame(`/research/session?task=${encodeURIComponent(linkedResearch)}`, copy.researchDesk, 'research');
}
