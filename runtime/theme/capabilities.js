const CREDENTIAL_KEY = 'ariadne-web.server-credential';
const PLUGINS_API = '/api/v1/plugins';
const MCP_API = '/api/v2/mcp/servers';
const WORKSPACES_API = '/api/v1/workspaces';
const BUNDLED_FOLDERS = new Map([
  ['ariadne-eukaryotic-discovery', 'eukaryotic-discovery'],
  ['ariadne-evidence-review', 'evidence-review'],
  ['ariadne-reading-notes', 'reading-notes'],
  ['nature-skills', 'nature-skills'],
  ['deepmind-science-skills', 'deepmind-science-skills'],
]);
const englishCount = (count, singular) => count + ' ' + singular + (count === 1 ? '' : 's');

const strings = {
  zh: {
    title: '能力', plugins: '插件', skills: '技能', mcp: 'MCP',
    description: '管理在对话中使用的插件、技能与 MCP 服务。',
    close: '返回对话', search: { plugins: '搜索插件', skills: '搜索技能', mcp: '搜索 MCP 服务' },
    refresh: '刷新', importPlugin: '导入插件', importTitle: '导入本地插件',
    importPath: '插件目录', importPlaceholder: '粘贴插件目录的绝对路径',
    browse: '选取目录…', cancel: '取消', confirmImport: '确认安装',
    importHint: '请选择包含 ariadne.plugin.json 的本地目录。',
    importConsent: '确认后将安装此插件。新插件会启用，已有的同 ID 插件将更新。请确认目录来源可信。',
    folderInvalid: '请输入本地插件目录的绝对路径。',
    browseFailed: '未能打开目录选择器。可手动输入目录路径。',
    all: '全部', bundled: '随应用提供', installed: '已安装', catalog: '插件目录',
    available: '可安装', enabled: '已启用', disabled: '已停用',
    pluginError: '加载失败', statusUnknown: '已安装 · 状态待核对',
    install: '安装', update: '更新', enable: '启用', disable: '停用',
    installedNotice: '插件已安装。', updatedNotice: '插件已更新。',
    enabledNotice: '插件已启用。', disabledNotice: '插件已停用。',
    pluginCount: (count) => count + ' 个插件', skillCount: (count) => count + ' 个技能',
    serverCount: (count) => count + ' 个服务',
    pluginComponents: (plugin) => [
      plugin.skillCount > 0 && (plugin.skillCount + ' 个技能'),
      plugin.mcpServerCount > 0 && ('MCP ' + plugin.enabledMcpServerCount + '/' + plugin.mcpServerCount + ' 启用'),
      plugin.commandCount > 0 && (plugin.commandCount + ' 个命令'),
      plugin.hookCount > 0 && (plugin.hookCount + ' 个钩子'),
    ].filter(Boolean),
    viewPlugin: (name) => `查看 ${name} 的内容`, sourcePlugin: (name) => `来自 ${name}`,
    closeDetails: '关闭', retry: '重试', mcpServers: 'MCP 服务',
    noIncludedSkills: '此插件不包含技能。', noIncludedMcp: '此插件不包含 MCP 服务。',
    contentsUnavailable: '暂时无法查看此插件的内容。',
    projectedSkills: '项目可用技能', workspace: '项目',
    skillSource: { builtin: '内置', plugin: '插件', extra: '已配置的技能', user: '个人技能', project: '项目技能' },
    manualSkill: '手动调用', workspaceEmpty: '在对话里打开一个项目后，即可查看该项目可用的技能。',
    noSkills: '这个项目暂无可用技能。可在「插件」页安装技能包。',
    noMcp: '暂无已配置的 MCP 服务。',
    noPlugins: '暂无可显示的插件。', noInstalled: '暂无已安装的插件。',
    noResults: '没有匹配的条目。', serviceList: '已配置的服务',
    configured: '待验证', passed: '连接通过', failed: '连接失败',
    builtin: '内置', userMcp: '个人配置', contributed: '插件提供', test: '测试连接',
    checking: '正在测试…', probePassed: '连接测试通过。', probeFailed: '连接测试未通过。',
    mcpAdd: '添加 MCP 服务', mcpDescription: '先测试连接，再将服务添加到对话。',
    mcpSave: '添加服务', mcpName: '服务名称', mcpTransport: '传输方式',
    mcpHttp: 'Streamable HTTP', mcpStdio: '本地命令（stdio）', mcpUrl: '服务 URL',
    mcpRemoteOptions: '认证选项', mcpTokenEnv: 'Bearer Token 环境变量名（可选）',
    mcpHeaders: '附加请求头（可选，JSON 对象）', mcpCommand: '可执行文件',
    mcpLocalHelp: '测试时会使用下方参数运行此程序。',
    mcpArgs: '参数（可选，JSON 数组）', mcpLocalOptions: '进程选项',
    mcpCwd: '工作目录（可选）', mcpEnv: '环境变量（可选，JSON 对象）',
    mcpNameInvalid: '请输入服务名称。', mcpDuplicate: '已有同名服务，请使用其他名称。',
    mcpUrlInvalid: '请输入有效的 HTTP 或 HTTPS 服务 URL。认证信息可在认证选项里填写。',
    mcpTokenEnvInvalid: '请输入环境变量名，变量名中不能包含空格或等号。',
    mcpHeadersInvalid: '请求头须为有效的 JSON 对象，且名称和值须符合 HTTP 规范。',
    mcpCommandInvalid: '请输入启动服务用的可执行命令。',
    mcpArgsInvalid: '参数须为仅含字符串的 JSON 数组。',
    mcpEnvInvalid: '环境变量须为 JSON 对象，且所有值均为字符串。',
    mcpTestAgain: '请测试修改后的配置。',
    mcpSaveFailed: '未能添加服务。请刷新列表检查名称，再重试。',
    mcpSaved: '已添加服务。可以返回对话使用。',
    loading: '正在读取…', working: '正在应用更改…',
    authFailed: '登录已过期。请重新打开 AriadneBuddy。',
    networkFailed: '未能连接 AriadneBuddy。', serverFailed: '服务未能完成请求。',
    catalogUnavailable: '插件目录暂时无法读取。',
    installedUnavailable: '已安装插件列表暂时无法读取。',
    loadFailed: '未能读取当前内容。请刷新重试。',
    transports: { stdio: '本地进程', http: 'HTTP', sse: 'SSE' },
    origins: { 'local-path': '本地目录', 'zip-url': '远程压缩包', github: 'GitHub' },
    packageNames: {
      'ariadne-eukaryotic-discovery': ['真核生物发现策略', '把动物或其他真核生物的天然产物问题整理为可审计的发现简报，覆盖成簇核心酶、非簇后修饰酶与跨界共生途径。'],
      'ariadne-evidence-review': ['证据复核', '核对已有报告、数据表和引用，记录可验证的证据与待确认问题。'],
      'ariadne-reading-notes': ['资料阅读笔记', '把已提供的项目资料整理为带来源定位的阅读笔记。'],
      'nature-skills': ['Nature Skills', '撰写和润色科研手稿，核查引文与参考文献。'],
      'deepmind-science-skills': ['Google DeepMind Science Skills', '从 arXiv 和 OpenAlex 检索论文与来源元数据。'],
    },
  },
  en: {
    title: 'Capabilities', plugins: 'Plugins', skills: 'Skills', mcp: 'MCP',
    description: 'Manage the plugins, skills, and MCP services you use in Chat.',
    close: 'Back to chat', search: { plugins: 'Search plugins', skills: 'Search skills', mcp: 'Search MCP servers' },
    refresh: 'Refresh', importPlugin: 'Import plugin', importTitle: 'Import a local plugin',
    importPath: 'Plugin directory', importPlaceholder: 'Paste the absolute path of a plugin directory',
    browse: 'Choose folder…', cancel: 'Cancel', confirmImport: 'Install plugin',
    importHint: 'Select a local directory containing ariadne.plugin.json.',
    importConsent: 'Confirm to install this plugin. New plugins are enabled. A matching plugin ID updates the existing installation. Use a folder you trust.',
    folderInvalid: 'Enter the absolute path of a local plugin directory.',
    browseFailed: 'The folder picker did not open. Enter the directory path instead.',
    all: 'All', bundled: 'Bundled', installed: 'Installed', catalog: 'Catalog',
    available: 'Available', enabled: 'Enabled', disabled: 'Disabled',
    pluginError: 'Load failed', statusUnknown: 'Installed · not verified',
    install: 'Install', update: 'Update', enable: 'Enable', disable: 'Disable',
    installedNotice: 'Plugin installed.', updatedNotice: 'Plugin updated.',
    enabledNotice: 'Plugin enabled.', disabledNotice: 'Plugin disabled.',
    pluginCount: (count) => englishCount(count, 'plugin'), skillCount: (count) => englishCount(count, 'skill'),
    serverCount: (count) => englishCount(count, 'server'),
    pluginComponents: (plugin) => [
      plugin.skillCount > 0 && englishCount(plugin.skillCount, 'skill'),
      plugin.mcpServerCount > 0 && ('MCP ' + plugin.enabledMcpServerCount + '/' + plugin.mcpServerCount + ' enabled'),
      plugin.commandCount > 0 && englishCount(plugin.commandCount, 'command'),
      plugin.hookCount > 0 && englishCount(plugin.hookCount, 'hook'),
    ].filter(Boolean),
    viewPlugin: (name) => `View contents for ${name}`, sourcePlugin: (name) => `From ${name}`,
    closeDetails: 'Close', retry: 'Try again', mcpServers: 'MCP servers',
    noIncludedSkills: 'No skills included.', noIncludedMcp: 'No MCP servers included.',
    contentsUnavailable: 'This plugin’s contents are currently unavailable.',
    projectedSkills: 'Skills available in this project', workspace: 'Project',
    skillSource: { builtin: 'Built in', plugin: 'Plugin', extra: 'Configured skill', user: 'Personal', project: 'Project' },
    manualSkill: 'Manual invocation', workspaceEmpty: 'Open a project in Chat to see its available skills.',
    noSkills: 'This project has no available skills. Install skill packs from Plugins.',
    noMcp: 'No MCP servers are configured.',
    noPlugins: 'No plugins to show.', noInstalled: 'No plugins installed yet.',
    noResults: 'No matching entries.', serviceList: 'Configured services',
    configured: 'Untested', passed: 'Connection passed', failed: 'Connection failed',
    builtin: 'Built in', userMcp: 'Personal configuration', contributed: 'Provided by a plugin', test: 'Test connection',
    checking: 'Testing…', probePassed: 'Connection test passed.', probeFailed: 'Connection test failed.',
    mcpAdd: 'Add MCP server', mcpDescription: 'Test the connection before adding this server to Chat.',
    mcpSave: 'Add server', mcpName: 'Server name', mcpTransport: 'Transport',
    mcpHttp: 'Streamable HTTP', mcpStdio: 'Local command (stdio)', mcpUrl: 'Server URL',
    mcpRemoteOptions: 'Authentication options', mcpTokenEnv: 'Bearer token environment variable (optional)',
    mcpHeaders: 'Additional headers (optional JSON object)', mcpCommand: 'Executable',
    mcpLocalHelp: 'Testing runs this executable with the arguments below.',
    mcpArgs: 'Arguments (optional JSON array)', mcpLocalOptions: 'Process options',
    mcpCwd: 'Working directory (optional)', mcpEnv: 'Environment variables (optional JSON object)',
    mcpNameInvalid: 'Enter a server name.', mcpDuplicate: 'A server with this name already exists. Choose a different name.',
    mcpUrlInvalid: 'Enter a valid HTTP or HTTPS server URL. Use the authentication options for credentials.',
    mcpTokenEnvInvalid: 'Enter an environment variable name without spaces or an equals sign.',
    mcpHeadersInvalid: 'Enter a JSON object with valid HTTP header names and string values.',
    mcpCommandInvalid: 'Enter the executable that starts the server.',
    mcpArgsInvalid: 'Enter a JSON array of strings for the arguments.',
    mcpEnvInvalid: 'Enter a JSON object with string values for the environment variables.',
    mcpTestAgain: 'Test the updated configuration before adding the server.',
    mcpSaveFailed: 'Could not add the server. Refresh the server list and check the name, then retry.',
    mcpSaved: 'Server added. You can return to Chat to use it.',
    loading: 'Loading…', working: 'Applying changes…',
    authFailed: 'Your session expired. Reopen AriadneBuddy.',
    networkFailed: 'Could not connect to AriadneBuddy.', serverFailed: 'The server could not complete the request.',
    catalogUnavailable: 'The plugin catalog is temporarily unavailable.',
    installedUnavailable: 'The installed plugin list is temporarily unavailable.',
    loadFailed: 'Could not load this tab. Refresh to try again.',
    transports: { stdio: 'Local process', http: 'HTTP', sse: 'SSE' },
    origins: { 'local-path': 'Local directory', 'zip-url': 'Remote archive', github: 'GitHub' },
    packageNames: {
      'ariadne-eukaryotic-discovery': ['Eukaryotic Discovery', 'Turn animal or other eukaryotic natural-product questions into auditable discovery briefs for clustered enzymes, non-clustered modification steps, and cross-kingdom pathways.'],
      'ariadne-evidence-review': ['Evidence Review', 'Check existing reports, data tables, and citations. Record what the evidence supports and what needs review.'],
      'ariadne-reading-notes': ['Reading Notes', 'Turn provided project documents into notes with source locations.'],
      'nature-skills': ['Nature Skills', 'Draft, polish, and check citations for research manuscripts.'],
      'deepmind-science-skills': ['Google DeepMind Science Skills', 'Search arXiv and OpenAlex for papers and source metadata.'],
    },
  },
};

const get = (id) => document.getElementById(id);
const close = get('capability-close');
const search = get('capability-search');
const searchLabel = get('capability-search-label');
const refreshButton = get('capability-refresh');
const importButton = get('capability-import');
const mcpAddButton = get('capability-add-mcp');
const filters = get('capability-filters');
const status = get('capability-status');
const content = get('capability-content');
const tabs = [...document.querySelectorAll('.capability-tab[data-tab]')];

const pluginDialog = get('plugin-details-dialog');
const pluginDetailsTitle = get('plugin-details-title');
const pluginDetailsClose = get('plugin-details-close');
const pluginDetailsDescription = get('plugin-details-description');
const pluginDetailsMeta = get('plugin-details-meta');
const pluginDetailsStatus = get('plugin-details-status');
const pluginDetailsRetry = get('plugin-details-retry');
const pluginDetailsContents = get('plugin-details-contents');
const pluginDetailsBody = pluginDetailsContents.parentElement;
const dialog = get('import-dialog');
const importForm = get('import-form');
const importPath = get('import-path');
const browse = get('import-browse');
const cancel = get('import-cancel');
const importStatus = get('import-status');
const submit = importForm.querySelector('button[type="submit"]');
const mcpDialog = get('mcp-dialog');
const mcpForm = get('mcp-form');
const mcpConfig = get('mcp-config');
const mcpTransport = get('mcp-transport');
const mcpName = get('mcp-name');
const mcpStatus = get('mcp-status');
const mcpCancel = get('mcp-cancel');
const mcpTest = get('mcp-test');
const mcpSave = get('mcp-save');

let locale = preference();
let copy = strings[locale];
let tab = 'plugins';
let pluginFilter = 'all';
let workspaceId = '';
let activeLoad = 0;
let loading = false;
let mutating = false;
let choosingFolder = false;
let installed = [];
let catalog = [];
let workspaces = [];
let skills = [];
let servers = [];
let failures = [];
let notice = '';
let pluginDetails = null;
const probes = new Map();
let mcpAction = '';
let testedMcp = null;
let mcpRevision = 0;
let mcpMessageKey = '';

function preference() {
  try {
    if (localStorage.getItem('ariadne-locale') === 'zh') return 'zh';
  } catch { /* Use the default language when storage is unavailable. */ }
  return 'en';
}

function credential() {
  try {
    const stored = JSON.parse(localStorage.getItem(CREDENTIAL_KEY));
    if (stored?.version === 1 && typeof stored.credential === 'string' && stored.expiresAt > Date.now()) {
      return stored.credential;
    }
  } catch { /* No usable local credential. */ }
  return null;
}

async function request(path, body) {
  const token = credential();
  if (!token) throw new Error(copy.authFailed);
  const headers = { Accept: 'application/json', Authorization: 'Bearer ' + token };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  let response;
  try {
    response = await fetch(path, {
      method: body === undefined ? 'GET' : 'POST',
      headers,
      cache: 'no-store',
      redirect: 'error',
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(body === undefined ? 15_000 : 45_000),
    });
  } catch {
    throw new Error(copy.networkFailed);
  }
  if (response.status === 401) throw new Error(copy.authFailed);
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const message = typeof payload?.error === 'string' ? payload.error.trim().slice(0, 320) : '';
    throw new Error(message || copy.serverFailed);
  }
  if (payload?.code === 0 && payload.data != null) return payload.data;
  return payload;
}

function resultItems(payload, key) {
  const items = key === undefined ? payload : payload?.[key];
  if (!Array.isArray(items)) throw new Error(copy.serverFailed);
  return items;
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(text, look, action, handler) {
  const node = element('button', 'capability-button capability-' + look, text);
  node.type = 'button';
  node.dataset.action = action;
  node.addEventListener('click', handler);
  return node;
}

function absoluteFolder(value) {
  return value.length <= 4096 && !/[\u0000-\u001F\u007F]/.test(value) &&
    (/^\/[^/]/.test(value) || /^[A-Za-z]:[\\/].+/.test(value));
}

function picker() {
  try {
    const bridge = window.parent.ariadneDesktop;
    if (typeof bridge?.pickPluginFolder === 'function') return () => bridge.pickPluginFolder();
  } catch { /* The directory can be entered manually. */ }
  return null;
}

function localize() {
  document.documentElement.lang = locale === 'zh' ? 'zh-CN' : 'en';
  document.title = copy.title + ' · AriadneBuddy';
  for (const node of document.querySelectorAll('[data-copy]')) {
    const text = copy[node.dataset.copy];
    if (typeof text === 'string') node.textContent = text;
  }
  document.querySelector('.capability-tabs')?.setAttribute('aria-label', copy.title);
  get('import-title').textContent = copy.importTitle;
  get('import-description').textContent = copy.importHint + ' ' + copy.importConsent;
  importPath.placeholder = copy.importPlaceholder;
  submit.textContent = copy.confirmImport;
  showMcpStatus(mcpMessageKey);
  for (const [node, label] of [[close, copy.close], [refreshButton, copy.refresh]]) {
    node.setAttribute('aria-label', label);
    node.title = label;
  }
  close.hidden = window.parent === window;
  browse.hidden = !picker();
  if (pluginDialog.open) renderPluginDetails();
}

function badge(text, tone) {
  const node = element('span', 'capability-badge', text);
  node.dataset.tone = tone;
  return node;
}

function card(kind, title, description, state, meta, actions) {
  const outer = element('article', 'capability-card');
  const head = element('div', 'capability-card-head');
  const glyph = element('span', 'capability-glyph');
  glyph.dataset.kind = kind;
  glyph.setAttribute('aria-hidden', 'true');
  const heading = element('h3');
  heading.append(title);
  head.append(glyph, heading);
  if (state) head.append(state);
  outer.append(head);
  if (description) outer.append(element('p', 'capability-card-description', description));
  if (meta.length) {
    const details = element('div', 'capability-meta');
    for (const item of meta) details.append(typeof item === 'string' ? element('span', '', item) : item);
    outer.append(details);
  }
  if (actions.length) {
    const row = element('div', 'capability-card-actions');
    row.append(...actions);
    outer.append(row);
  }
  return outer;
}

function section(title, cards, countLabel) {
  const outer = element('section', 'capability-section');
  const head = element('div', 'capability-section-head');
  head.append(element('h2', '', title), element('span', 'capability-count', countLabel(cards.length)));
  const grid = element('div', 'capability-grid');
  grid.append(...cards);
  outer.append(head, grid);
  content.append(outer);
}

function matches(query, ...text) {
  if (!query.length) return true;
  const fields = text.filter((item) => typeof item === 'string').map(normalizeSearch);
  return query.every((term) => fields.some((item) => item.includes(term)));
}

function normalizeSearch(value) {
  return value.normalize('NFKC').toLocaleLowerCase();
}

function placeholder(text) {
  content.append(element('div', 'capability-empty', text));
}

function pluginState(record, entry) {
  if (record?.state === 'error' || record?.hasErrors) return badge(copy.pluginError, 'error');
  if (record) return badge(record.enabled ? copy.enabled : copy.disabled, record.enabled ? 'good' : 'neutral');
  if (entry?.installed) return badge(copy.statusUnknown, 'neutral');
  return badge(copy.available, 'neutral');
}

function bundledEntry(entry) {
  const folder = BUNDLED_FOLDERS.get(entry?.id);
  return folder !== undefined && entry.tier === 'official' && absoluteFolder(entry.source) &&
    entry.source.replaceAll('\\', '/').endsWith('/plugins/' + folder);
}

function localizedPackage(record, entry) {
  if (bundledEntry(entry) && (!record || record.originalSource === entry.source)) {
    return copy.packageNames[entry.id];
  }
  return [];
}

function pluginSummary(id, record, entry, details) {
  const [localizedTitle, localizedDescription] = localizedPackage(record, entry);
  const title = localizedTitle ?? record?.displayName ?? details?.displayName ?? entry?.displayName ?? id;
  const description = localizedDescription ?? details?.description ?? entry?.description;
  const version = record?.version ?? entry?.version;
  const meta = [localizedTitle ? copy.bundled : copy.origins[record?.source]].filter(Boolean);
  if (version) meta.push('v' + version);
  return { title, description, meta };
}

function pluginCard(record, entry) {
  const id = record?.id ?? entry.id;
  const { title, description, meta } = pluginSummary(id, record, entry);
  if (record) meta.push(...copy.pluginComponents(record));
  const name = pluginDetailsButton(id, title, 'capability-card-title', 'view-plugin');
  name.setAttribute('aria-label', copy.viewPlugin(title));
  const actions = [];
  if (record) {
    const action = record.enabled ? 'disable' : 'enable';
    actions.push(button(copy[action], 'quiet', action, () => changePlugin(action, id)));
  }
  if (entry?.source && absoluteFolder(entry.source) &&
      ((!record && !entry.installed) || (record && entry.updateAvailable))) {
    const action = record ? 'update' : 'install';
    actions.push(button(copy[action], 'primary', action, () => changePlugin(action, id, entry.source)));
  }
  for (const node of actions) node.disabled = mutating;
  const result = card('plugin', name, description, pluginState(record, entry), meta, actions);
  result.dataset.pluginId = id;
  return result;
}

function pluginDetailsButton(id, label, className, action) {
  const node = element('button', className, label);
  node.type = 'button';
  node.dataset.action = action;
  node.setAttribute('aria-haspopup', 'dialog');
  node.addEventListener('click', () => openPluginDetails(id, node));
  return node;
}

function pluginRecords(id) {
  return [installed.find((record) => record.id === id), catalog.find((entry) => entry.id === id)];
}

function openPluginDetails(id, trigger) {
  if (pluginDialog.open) return;
  pluginDetails = { id, trigger, result: null, failed: false };
  renderPluginDetails();
  pluginDialog.showModal();
  pluginDetailsBody.scrollTop = 0;
  void loadPluginDetails(pluginDetails);
}

async function loadPluginDetails(details) {
  try {
    const result = await request(PLUGINS_API + '/' + encodeURIComponent(details.id) + '/contents');
    if (result.id !== details.id || !Array.isArray(result.skills) || !Array.isArray(result.mcpServers)) {
      throw new Error(copy.contentsUnavailable);
    }
    details.result = result;
  } catch {
    details.failed = true;
  }
  if (pluginDetails === details && pluginDialog.open) renderPluginDetails();
}

function renderPluginDetails() {
  const { id, result, failed } = pluginDetails;
  const [record, entry] = pluginRecords(id);
  const { title, description, meta } = pluginSummary(id, record, entry, result);
  pluginDetailsTitle.textContent = title;
  pluginDetailsDescription.textContent = description ?? '';
  pluginDetailsDescription.hidden = !description;
  pluginDetailsMeta.replaceChildren(...meta.map((item) => element('span', '', item)));
  if (record || entry) pluginDetailsMeta.prepend(pluginState(record, entry));
  pluginDetailsMeta.hidden = !pluginDetailsMeta.children.length;
  pluginDetailsStatus.textContent = failed ? copy.contentsUnavailable : result ? '' : copy.loading;
  pluginDetailsRetry.hidden = !failed;
  pluginDetailsContents.hidden = !result;
  if (!result) return;

  renderIncluded('skills', result.skills.map((skill) => {
    const row = element('li');
    row.append(element('p', 'capability-included-name', skill.name));
    if (skill.description) row.append(element('p', 'capability-card-description', skill.description));
    return row;
  }));
  renderIncluded('mcp', result.mcpServers.map((server) => {
    const row = element('li');
    row.append(element('p', 'capability-included-name', server.name));
    const meta = element('div', 'capability-meta');
    const transport = copy.transports[server.transport];
    if (transport) meta.append(element('span', '', transport));
    if (typeof server.enabled === 'boolean') {
      meta.append(badge(server.enabled ? copy.enabled : copy.disabled, server.enabled ? 'good' : 'neutral'));
    }
    if (meta.children.length) row.append(meta);
    return row;
  }));
}

function renderIncluded(kind, rows) {
  const list = get('plugin-details-' + kind);
  list.hidden = !rows.length;
  list.replaceChildren(...rows);
  get('plugin-details-' + kind + '-count').textContent = rows.length ? rows.length : '';
  get('plugin-details-' + kind + '-empty').hidden = Boolean(rows.length);
}

pluginDetailsClose.addEventListener('click', () => pluginDialog.close());
pluginDetailsRetry.addEventListener('click', () => {
  if (!pluginDetails?.failed) return;
  pluginDetailsClose.focus();
  pluginDetails.failed = false;
  renderPluginDetails();
  void loadPluginDetails(pluginDetails);
});
pluginDialog.addEventListener('close', () => {
  if (pluginDialog.open || !pluginDetails) return;
  const { trigger } = pluginDetails;
  pluginDetails = null;
  const returnFocus = trigger.isConnected ? trigger : findCardAction(trigger.closest('.capability-card'), trigger.dataset.action);
  (returnFocus ?? tabs.find((option) => option.dataset.tab === tab))?.focus({ preventScroll: true });
});

function matchesPlugin(query, record, entry) {
  return matches(query, record?.id ?? entry.id, record?.displayName, entry?.displayName, entry?.description,
    ...localizedPackage(record, entry), ...(Array.isArray(entry?.keywords) ? entry.keywords : []));
}

function showPlugins(query) {
  const byId = new Map(installed.map((item) => [item.id, item]));
  const catalogIds = new Set(catalog.map((item) => item.id));
  if (pluginFilter === 'installed') {
    const listed = installed
      .map((item) => [item, catalog.find((entry) => entry.id === item.id)])
      .filter(([record, entry]) => matchesPlugin(query, record, entry))
      .map(([record, entry]) => pluginCard(record, entry));
    const partial = catalog
      .filter((entry) => entry.installed && !byId.has(entry.id) && matchesPlugin(query, undefined, entry))
      .map((entry) => pluginCard(undefined, entry));
    if (listed.length + partial.length) section(copy.installed, [...listed, ...partial], copy.pluginCount);
    else if (!failures.length) placeholder(query.length ? copy.noResults : copy.noInstalled);
    return;
  }

  const found = catalog.filter((entry) => matchesPlugin(query, byId.get(entry.id), entry));
  const bundled = found.filter(bundledEntry);
  const other = found.filter((entry) => !bundledEntry(entry));
  if (bundled.length) section(copy.bundled, bundled.map((entry) => pluginCard(byId.get(entry.id), entry)), copy.pluginCount);
  if (pluginFilter === 'bundled') {
    if (!bundled.length && !failures.length) placeholder(query.length ? copy.noResults : copy.noPlugins);
    return;
  }
  if (other.length) section(copy.catalog, other.map((entry) => pluginCard(byId.get(entry.id), entry)), copy.pluginCount);
  const imported = installed.filter((item) => !catalogIds.has(item.id) && matchesPlugin(query, item, undefined));
  if (imported.length) section(copy.installed, imported.map((item) => pluginCard(item, undefined)), copy.pluginCount);
  if (!found.length && !imported.length && !failures.length) placeholder(query.length ? copy.noResults : copy.noPlugins);
}

function showSkills(query) {
  if (!workspaces.length) {
    if (!failures.length) placeholder(copy.workspaceEmpty);
    return;
  }
  const items = skills
    .filter((skill) => !skill.scopes || skill.scopes.includes('web'))
    .map((skill) => {
      const id = skill.plugin_id;
      const source = copy.skillSource[id ? 'plugin' : skill.source];
      const pluginName = id ? pluginSummary(id, ...pluginRecords(id)).title : undefined;
      return { skill, source, pluginName };
    })
    .filter(({ skill, source, pluginName }) => matches(query, skill.name, skill.description, source, pluginName, skill.plugin_id));
  if (!items.length) {
    if (!failures.length) placeholder(query.length ? copy.noResults : copy.noSkills);
    return;
  }
  section(copy.projectedSkills, items.map(({ skill, source, pluginName }) => {
    const meta = [skill.plugin_id
      ? pluginDetailsButton(skill.plugin_id, copy.sourcePlugin(pluginName), 'capability-source-link', 'source-plugin')
      : source];
    if (skill.disable_model_invocation === true) meta.push(copy.manualSkill);
    const item = card('skill', skill.name, skill.description, null, meta.filter(Boolean), []);
    item.dataset.skillName = skill.name;
    return item;
  }), copy.skillCount);
}

function showServers(query) {
  const items = servers.filter((server) => matches(query, server.name, server.pluginName, copy.transports[server.transport]));
  if (!items.length) {
    if (!failures.length) placeholder(query.length ? copy.noResults : copy.noMcp);
    return;
  }
  section(copy.serviceList, items.map((server) => {
    const probe = probes.get(server.name);
    const captions = {
      pending: [copy.checking, 'neutral'],
      passed: [copy.passed, 'good'],
      failed: [copy.failed, 'error'],
    };
    const [label, tone] = captions[probe] ?? [copy.configured, 'neutral'];
    const builtin = server.name === 'ariadne' && server.source === 'global';
    const source = builtin
      ? copy.builtin : server.source === 'plugin' ? server.pluginName || copy.contributed : copy.userMcp;
    const check = button(copy.test, 'quiet', 'test', () => testMcp(server.name));
    check.disabled = probe === 'pending';
    const title = builtin ? 'Ariadne' : server.name;
    const item = card('mcp', title, '', badge(label, tone), [source, copy.transports[server.transport]].filter(Boolean), [check]);
    item.dataset.mcpName = server.name;
    return item;
  }), copy.serverCount);
}

function showFilters() {
  filters.replaceChildren();
  filters.hidden = tab === 'mcp' || (tab === 'skills' && !workspaces.length);
  if (tab === 'plugins') {
    for (const option of ['all', 'bundled', 'installed']) {
      const action = button(copy[option], 'quiet', option, () => {
        pluginFilter = option;
        showFilters();
        render();
        filters.querySelector('[data-action="' + option + '"]')?.focus();
      });
      action.setAttribute('aria-pressed', String(pluginFilter === option));
      filters.append(action);
    }
  }
  if (tab === 'skills' && workspaces.length) {
    const label = element('label', 'capability-workspace', copy.workspace);
    const selector = element('select');
    for (const item of workspaces) {
      const option = element('option', '', item.name);
      option.value = item.id;
      selector.append(option);
    }
    selector.value = workspaceId;
    selector.addEventListener('change', () => {
      workspaceId = selector.value;
      skills = [];
      void load();
    });
    label.append(selector);
    filters.append(label);
  }
}

function cardEntity(card) {
  return card?.dataset.pluginId ?? card?.dataset.skillName ?? card?.dataset.mcpName;
}

function findCardAction(card, action) {
  const entity = cardEntity(card);
  if (!entity || !action) return undefined;
  const next = [...content.querySelectorAll('.capability-card')].find((item) => cardEntity(item) === entity);
  return [...next?.querySelectorAll('button:not(:disabled)') ?? []].find((item) => item.dataset.action === action);
}

function render() {
  const focused = document.activeElement;
  const row = focused?.closest('.capability-card');
  const action = row ? focused.dataset.action : undefined;
  for (const option of tabs) {
    const selected = option.dataset.tab === tab;
    option.setAttribute('aria-selected', String(selected));
    option.tabIndex = selected ? 0 : -1;
  }
  const selected = tabs.find((option) => option.dataset.tab === tab);
  if (selected?.id) content.setAttribute('aria-labelledby', selected.id);
  content.setAttribute('aria-busy', String(loading || mutating));
  search.placeholder = copy.search[tab];
  searchLabel.textContent = copy.search[tab];
  importButton.hidden = tab !== 'plugins';
  importButton.disabled = mutating;
  mcpAddButton.hidden = tab !== 'mcp';
  mcpAddButton.disabled = loading;
  refreshButton.disabled = loading || mutating;
  status.textContent = [loading ? copy.loading : mutating ? copy.working : notice, ...failures].filter(Boolean).join(' ');
  content.replaceChildren();
  const query = normalizeSearch(search.value).trim().split(/\s+/).filter(Boolean);
  if (!loading) {
    if (tab === 'plugins') showPlugins(query);
    if (tab === 'skills') showSkills(query);
    if (tab === 'mcp') showServers(query);
  }
  findCardAction(row, action)?.focus();
  if (pluginDialog.open) renderPluginDetails();
}

async function loadPluginCatalog(generation) {
  const results = await Promise.allSettled([
    request(PLUGINS_API).then((payload) => resultItems(payload, 'plugins')),
    request(PLUGINS_API + '/marketplace').then((payload) => resultItems(payload, 'entries')),
  ]);
  if (generation !== activeLoad) return;
  installed = results[0].status === 'fulfilled' ? results[0].value : [];
  catalog = results[1].status === 'fulfilled' ? results[1].value : [];
  if (results.every((result) => result.status === 'rejected')) {
    const error = results[0].reason.message;
    failures.push(error === copy.authFailed || error === copy.networkFailed ? error : copy.loadFailed);
  } else {
    if (results[0].status === 'rejected') failures.push(copy.installedUnavailable);
    if (results[1].status === 'rejected') failures.push(copy.catalogUnavailable);
  }
}

async function load() {
  const generation = ++activeLoad;
  const selected = tab;
  failures = [];
  loading = true;
  render();
  try {
    if (selected === 'plugins') {
      await loadPluginCatalog(generation);
    } else if (selected === 'skills') {
      const items = resultItems(await request(WORKSPACES_API), 'items');
      if (generation !== activeLoad) return;
      workspaces = items;
      if (!items.some((item) => item.id === workspaceId)) workspaceId = items[0]?.id ?? '';
      const found = workspaceId
        ? resultItems(await request(WORKSPACES_API + '/' + encodeURIComponent(workspaceId) + '/skills'), 'skills')
        : [];
      if (generation !== activeLoad) return;
      skills = found;
    } else if (selected === 'mcp') {
      const found = resultItems(await request(MCP_API));
      if (generation !== activeLoad) return;
      // The server may include config fields for editors. Keep only marketplace-safe metadata.
      servers = found
        .filter((server) => typeof server?.name === 'string')
        .map((server) => ({
          name: server.name, source: server.source, pluginName: server.plugin?.name,
          transport: server.config?.transport,
        }));
    }
  } catch (error) {
    if (generation !== activeLoad) return;
    if (selected === 'skills') skills = [];
    if (selected === 'mcp') servers = [];
    failures.push(error.message === copy.authFailed || error.message === copy.networkFailed ? error.message : copy.loadFailed);
  } finally {
    if (generation === activeLoad) {
      loading = false;
      showFilters();
      render();
    }
  }
}

async function changePlugin(action, id, source) {
  if (mutating) return;
  mutating = true;
  notice = '';
  render();
  try {
    if (source === undefined) {
      await request(PLUGINS_API + '/' + encodeURIComponent(id) + '/' + action, {});
      notice = action === 'enable' ? copy.enabledNotice : copy.disabledNotice;
    } else {
      const plugin = await request(PLUGINS_API, { source });
      notice = plugin.state === 'error' || plugin.hasErrors ? copy.pluginError
        : action === 'update' ? copy.updatedNotice : copy.installedNotice;
    }
  } catch (error) {
    notice = error.message;
  } finally {
    mutating = false;
    clearProbeResults();
    await load();
  }
}

function clearProbeResults() {
  for (const [name, state] of probes) {
    if (state !== 'pending') probes.delete(name);
  }
}

async function testMcp(name) {
  if (probes.get(name) === 'pending') return;
  probes.set(name, 'pending');
  notice = '';
  render();
  let passed = false;
  try {
    const result = await request(MCP_API + ':test', { name });
    passed = result.success === true;
  } catch { /* Connection diagnostics may contain private server details. */ }
  probes.set(name, passed ? 'passed' : 'failed');
  if (tab === 'mcp') {
    notice = passed ? copy.probePassed : copy.probeFailed;
    render();
  }
}

function showMcpStatus(key) {
  mcpMessageKey = key;
  mcpStatus.textContent = copy[key] ?? '';
}

function updateMcpControls() {
  const local = mcpTransport.value === 'stdio';
  get('mcp-remote-fields').hidden = local;
  get('mcp-local-fields').hidden = !local;
  const url = get('mcp-url');
  url.disabled = local;
  url.required = !local;
  const command = get('mcp-command');
  command.disabled = !local;
  command.required = local;
  mcpConfig.disabled = mcpAction !== '';
  mcpTest.disabled = mcpAction !== '';
  mcpSave.disabled = mcpAction !== '' || testedMcp === null;
  mcpCancel.disabled = mcpAction === 'saving';
}

function readMcpJson(id, validate, feedback) {
  const raw = get(id).value.trim();
  if (raw === '') return undefined;
  try {
    const parsed = JSON.parse(raw);
    if (validate(parsed)) return parsed;
  } catch { /* Use the localized field error without showing private values. */ }
  throw new Error(feedback);
}

function isStringMap(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) &&
    Object.values(value).every((entry) => typeof entry === 'string');
}

function isMcpHeaderMap(value) {
  if (!isStringMap(value)) return false;
  // Constructing Headers checks the protocol's field-name and field-value syntax.
  new Headers(value);
  return true;
}

function mcpDraft() {
  const name = mcpName.value.trim();
  if (!name || /[\x00-\x1f\x7f]/.test(name)) throw new Error('mcpNameInvalid');
  if (servers.some((server) => server.name === name)) throw new Error('mcpDuplicate');
  const transport = mcpTransport.value;
  if (transport === 'stdio') {
    const command = get('mcp-command').value.trim();
    if (!command || command.includes('\0')) throw new Error('mcpCommandInvalid');
    const args = readMcpJson('mcp-args', (value) => Array.isArray(value) &&
      value.every((entry) => typeof entry === 'string' && !entry.includes('\0')), 'mcpArgsInvalid');
    const env = readMcpJson('mcp-env', (value) => isStringMap(value) &&
      Object.entries(value).every(([key, entry]) => key && !/[\0=]/.test(key) && !entry.includes('\0')), 'mcpEnvInvalid');
    const cwd = get('mcp-cwd').value.trim() || undefined;
    return { name, transport, command, args, env, cwd };
  }
  let url;
  try {
    url = new URL(get('mcp-url').value.trim());
  } catch {
    throw new Error('mcpUrlInvalid');
  }
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) {
    throw new Error('mcpUrlInvalid');
  }
  const bearerTokenEnvVar = get('mcp-token-env').value.trim() || undefined;
  if (bearerTokenEnvVar && /[\s\0=]/.test(bearerTokenEnvVar)) throw new Error('mcpTokenEnvInvalid');
  const headers = readMcpJson('mcp-headers', isMcpHeaderMap, 'mcpHeadersInvalid');
  return { name, transport, url: url.href, headers, bearerTokenEnvVar };
}

mcpAddButton.addEventListener('click', () => {
  if (mcpDialog.open) return;
  updateMcpControls();
  mcpDialog.showModal();
  mcpName.focus();
});
mcpCancel.addEventListener('click', () => mcpDialog.close());
mcpDialog.addEventListener('cancel', (event) => {
  if (mcpAction === 'saving') event.preventDefault();
});
mcpDialog.addEventListener('close', () => {
  ++mcpRevision;
  mcpAction = '';
  testedMcp = null;
  mcpForm.reset();
  get('mcp-remote-options').open = false;
  get('mcp-local-options').open = false;
  showMcpStatus('');
  updateMcpControls();
  if (tab === 'mcp') mcpAddButton.focus();
});
mcpForm.addEventListener('input', () => {
  const requiresTest = testedMcp !== null || mcpMessageKey === 'mcpTestAgain';
  testedMcp = null;
  showMcpStatus(requiresTest ? 'mcpTestAgain' : '');
  updateMcpControls();
});
mcpTest.addEventListener('click', async () => {
  if (mcpAction || !mcpForm.reportValidity()) return;
  testedMcp = null;
  let server;
  try {
    server = mcpDraft();
  } catch (error) {
    showMcpStatus(error.message);
    updateMcpControls();
    return;
  }
  const revision = ++mcpRevision;
  mcpAction = 'testing';
  showMcpStatus('checking');
  updateMcpControls();
  let feedback = 'probeFailed';
  try {
    const result = await request(MCP_API + ':test', { server });
    if (result.success === true) feedback = 'probePassed';
  } catch { /* Backend diagnostics can contain credentials or command arguments. */ }
  if (!mcpDialog.open || revision !== mcpRevision) return;
  mcpAction = '';
  testedMcp = feedback === 'probePassed' ? server : null;
  showMcpStatus(feedback);
  updateMcpControls();
  (testedMcp ? mcpSave : mcpTest).focus();
});
mcpForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (mcpAction || testedMcp === null) return;
  const server = testedMcp;
  let unchanged = false;
  try {
    unchanged = JSON.stringify(mcpDraft()) === JSON.stringify(server);
  } catch { /* An edited or conflicting draft needs a fresh test. */ }
  if (!unchanged) {
    testedMcp = null;
    showMcpStatus('mcpTestAgain');
    updateMcpControls();
    mcpTest.focus();
    return;
  }
  mcpAction = 'saving';
  showMcpStatus('working');
  updateMcpControls();
  try {
    await request(MCP_API + '?activateInChats=true', server);
  } catch {
    mcpAction = '';
    showMcpStatus('mcpSaveFailed');
    updateMcpControls();
    mcpSave.focus();
    return;
  }
  mcpAction = '';
  probes.set(server.name, 'passed');
  search.value = '';
  notice = copy.mcpSaved;
  mcpDialog.close();
  await load();
  mcpAddButton.focus();
});

function updateImportControls() {
  importPath.disabled = mutating;
  submit.disabled = mutating || choosingFolder || !absoluteFolder(importPath.value.trim());
  cancel.disabled = mutating;
  browse.disabled = mutating || choosingFolder;
}

importButton.addEventListener('click', () => {
  if (dialog.open) return;
  importForm.reset();
  importStatus.textContent = '';
  updateImportControls();
  dialog.showModal();
  importPath.focus();
});
cancel.addEventListener('click', () => dialog.close());
dialog.addEventListener('cancel', (event) => {
  if (mutating) event.preventDefault();
});
importPath.addEventListener('input', () => {
  importStatus.textContent = '';
  updateImportControls();
});
browse.addEventListener('click', async () => {
  const pick = picker();
  if (!pick || choosingFolder || mutating) return;
  choosingFolder = true;
  updateImportControls();
  try {
    const path = await pick();
    if (dialog.open && typeof path === 'string' && path) {
      importPath.value = path;
      importStatus.textContent = '';
      importPath.focus();
    }
  } catch {
    if (dialog.open) importStatus.textContent = copy.browseFailed;
  } finally {
    choosingFolder = false;
    updateImportControls();
  }
});
importForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (mutating || choosingFolder) return;
  const source = importPath.value.trim();
  if (!absoluteFolder(source)) {
    importStatus.textContent = copy.folderInvalid;
    return;
  }
  notice = '';
  mutating = true;
  importStatus.textContent = copy.working;
  updateImportControls();
  render();
  try {
    const plugin = await request(PLUGINS_API, { source });
    if (plugin.state === 'error' || plugin.hasErrors) notice = copy.pluginError;
    else notice = installed.some((item) => item.id === plugin.id) ? copy.updatedNotice : copy.installedNotice;
    clearProbeResults();
    pluginFilter = 'all';
    search.value = '';
    dialog.close();
  } catch (error) {
    importStatus.textContent = error.message;
  } finally {
    mutating = false;
    updateImportControls();
    await load();
  }
});

function selectTab(value) {
  if (tab === value) return;
  tab = value;
  search.value = '';
  notice = '';
  showFilters();
  void load();
}

for (const [index, option] of tabs.entries()) {
  option.addEventListener('click', () => selectTab(option.dataset.tab));
  option.addEventListener('keydown', (event) => {
    const next = event.key === 'ArrowRight' ? (index + 1) % tabs.length
      : event.key === 'ArrowLeft' ? (index + tabs.length - 1) % tabs.length
      : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : undefined;
    if (next === undefined) return;
    event.preventDefault();
    tabs[next].focus();
    selectTab(tabs[next].dataset.tab);
  });
}
search.addEventListener('input', render);
refreshButton.addEventListener('click', () => {
  notice = '';
  if (tab === 'mcp') clearProbeResults();
  void load();
});

function closePane() {
  if (window.parent !== window) window.parent.postMessage({ type: 'ariadne:close-capabilities' }, location.origin);
}
close.addEventListener('click', closePane);
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !dialog.open && !mcpDialog.open && !pluginDialog.open && !event.defaultPrevented) {
    closePane();
  }
});
window.addEventListener('storage', (event) => {
  if (event.key === 'ariadne-web.color-scheme') {
    const scheme = event.newValue;
    document.documentElement.dataset.colorScheme = ['light', 'dark', 'system'].includes(scheme) ? scheme : 'light';
  }
  if (event.key !== 'ariadne-locale') return;
  const next = preference();
  if (next === locale) return;
  locale = next;
  copy = strings[locale];
  notice = '';
  localize();
  showFilters();
  void load();
});

localize();
showFilters();
void load();
