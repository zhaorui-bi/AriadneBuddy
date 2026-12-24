const CREDENTIAL_KEY = 'ariadne-web.server-credential';
const API = '/api/v1/campaigns';
const CAMPAIGN_ID = /^campaign_[a-f0-9]{24}$/;

const strings = {
  en: {
    eyebrow: 'Autonomous discovery', title: 'Discovery campaigns',
    description: 'Start a bounded research run, follow every stage, review candidates, and export the evidence report.',
    refresh: 'Refresh', newCampaign: 'New campaign', close: 'Back to chat', cancel: 'Cancel', createAndStart: 'Create and start',
    intakeHelp: 'Define the biological question and hard limits. The runner will not start engine work until the project brief is frozen.',
    name: 'Campaign name', organism: 'Organism', taxonomicScope: 'Taxonomic scope', compoundClass: 'Compound class',
    targetProduct: 'Target product', enzymeRole: 'Enzyme role', pathwayType: 'Pathway type',
    clustered: 'Clustered core enzyme', nonClustered: 'Non-clustered post-modification', crossKingdom: 'Cross-kingdom symbiosis', unknown: 'Unknown / broad mining',
    sourceCompartments: 'Source compartments', inputProteins: 'Protein FASTA paths', queryHmm: 'Query HMM path', referenceDir: 'Reference directory',
    sources: 'Literature sources', validationEndpoint: 'Validation endpoint', maxJobs: 'Maximum jobs', maxWallMinutes: 'Wall-clock limit (minutes)',
    synthesisMode: 'Stage synthesis', synthesisAuto: 'Auto (model + fallback)', synthesisDeterministic: 'Deterministic only',
    autoApprove: 'Automatically approve hypothesis and shortlist gates', allowEsmWaiver: 'Allow ESM waiver when unavailable',
    empty: 'No campaigns yet. Create a project to start an autonomous discovery run.', select: 'Select a campaign to inspect its run.',
    stage: 'Stage', status: 'Status', candidates: 'Candidates', decisions: 'Decision record', timeline: 'Stage timeline',
    budget: 'Budget', usedJobs: '{used}/{max} jobs', candidateCount: '{count} candidates', report: 'Run report',
    reportReady: 'The campaign report is ready.', reportPending: 'The report will be available after experimental design is frozen.',
    openReport: 'Open report', openDesk: 'Open in Research Desk', start: 'Start / resume', pause: 'Pause', cancelCampaign: 'Cancel campaign',
    confirmCancel: 'Cancel this campaign? Assigned computation will be stopped.', cancelled: 'Campaign cancelled.',
    created: 'Campaign created and started.', failed: 'The campaign request failed.', loading: 'Loading campaigns…',
    sequence: 'Sequence', rank: 'Rank', score: 'Score', classification: 'Classification', evidence: 'Evidence', limitations: 'Limitations',
    noCandidates: 'No candidates have been nominated yet.', noDecisions: 'No decisions recorded yet.',
    error: 'Error', updated: 'Updated', project: 'Project brief', source: 'Source', validation: 'Validation endpoint',
    pendingGate: 'Pending researcher gate', gateReasonPlaceholder: 'Optional rationale for the decision log…',
    approveGate: 'Approve & resume', waiveEsmGate: 'Waive ESM & resume', gateApplied: 'Gate decision recorded.',
    copyMarkdown: 'Copy Markdown', downloadMd: 'Download .md', downloadJson: 'Download .json', copied: 'Report copied to clipboard.',
  },
  zh: {
    eyebrow: '自主科学发现', title: '研究发现计划',
    description: '启动有预算边界的研究运行，跟踪每个阶段，审阅候选，并导出证据报告。',
    refresh: '刷新', newCampaign: '新建研究计划', close: '返回对话', cancel: '取消', createAndStart: '创建并启动',
    intakeHelp: '定义生物学问题与硬性限制。项目简报冻结前不会启动引擎计算。',
    name: '计划名称', organism: '生物体', taxonomicScope: '分类范围', compoundClass: '化合物类别',
    targetProduct: '目标产物', enzymeRole: '酶角色', pathwayType: '途径类型',
    clustered: '成簇核心酶', nonClustered: '非簇后修饰酶', crossKingdom: '跨界共生途径', unknown: '未知 / 普查挖掘',
    sourceCompartments: '来源区室', inputProteins: '蛋白 FASTA 路径', queryHmm: '查询 HMM 路径', referenceDir: '参照目录',
    sources: '文献来源', validationEndpoint: '验证终点', maxJobs: '最大作业数', maxWallMinutes: '墙钟时间上限（分钟）',
    synthesisMode: '阶段产物生成', synthesisAuto: '自动（模型增强 + 确定性回退）', synthesisDeterministic: '仅确定性模板',
    autoApprove: '自动批准假说与候选名单门禁', allowEsmWaiver: 'ESM 不可用时允许豁免',
    empty: '暂无研究计划。创建项目即可启动自主发现运行。', select: '选择一项研究计划查看运行详情。',
    stage: '阶段', status: '状态', candidates: '候选', decisions: '决策记录', timeline: '阶段时间线',
    budget: '预算', usedJobs: '{used}/{max} 个作业', candidateCount: '{count} 个候选', report: '运行报告',
    reportReady: '运行报告已生成。', reportPending: '实验设计冻结后即可生成报告。',
    openReport: '查看报告', openDesk: '在研究台打开', start: '启动 / 继续', pause: '暂停', cancelCampaign: '取消计划',
    confirmCancel: '确定取消这项研究计划吗？已分配的计算将停止。', cancelled: '研究计划已取消。',
    created: '研究计划已创建并启动。', failed: '研究计划请求失败。', loading: '正在读取研究计划…',
    sequence: '序列', rank: '排名', score: '得分', classification: '分类', evidence: '证据', limitations: '局限性',
    noCandidates: '尚未提名候选。', noDecisions: '暂无决策记录。',
    error: '错误', updated: '更新于', project: '项目简报', source: '来源', validation: '验证终点',
    pendingGate: '待研究者审批门禁', gateReasonPlaceholder: '可选：填写记入决策日志的理由…',
    approveGate: '批准并继续', waiveEsmGate: '豁免 ESM 并继续', gateApplied: '门禁决策已记录。',
    copyMarkdown: '复制 Markdown', downloadMd: '下载 .md', downloadJson: '下载 .json', copied: '已复制 Markdown 报告。',
  },
};

const locale = (() => { try { return localStorage.getItem('ariadne-locale') === 'zh' ? 'zh' : 'en'; } catch { return 'en'; } })();
const copy = strings[locale];
const stageLabels = locale === 'zh' ? {
  intake: '项目输入', literature: '文献', hypothesis: '假说', pathway: '途径', discovery: '挖掘',
  filtering: '过滤', nomination: '提名', audit: '审计', experiment: '实验设计', report: '报告',
} : {
  intake: 'Intake', literature: 'Literature', hypothesis: 'Hypothesis', pathway: 'Pathway', discovery: 'Discovery',
  filtering: 'Filtering', nomination: 'Nomination', audit: 'Audit', experiment: 'Experiment', report: 'Report',
};
const statusLabels = locale === 'zh' ? {
  draft: '草稿', running: '运行中', waiting: '等待', completed: '已完成', failed: '失败', cancelled: '已取消',
  pending: '待开始', skipped: '已跳过',
} : {
  draft: 'Draft', running: 'Running', waiting: 'Waiting', completed: 'Completed', failed: 'Failed', cancelled: 'Cancelled',
  pending: 'Pending', skipped: 'Skipped',
};
const get = (id) => document.getElementById(id);
const list = get('campaign-list');
const detail = get('campaign-detail');
const status = get('campaign-status');
const dialog = get('campaign-dialog');
const form = get('campaign-form');
const formError = get('campaign-form-error');
const reportDialog = get('report-dialog');
let selected = new URLSearchParams(location.search).get('campaign');
if (selected && !CAMPAIGN_ID.test(selected)) selected = null;
let pollTimer;
let currentReport = null;

function credential() {
  try {
    const stored = JSON.parse(localStorage.getItem(CREDENTIAL_KEY));
    if (stored?.version === 1 && typeof stored.credential === 'string' && stored.expiresAt > Date.now()) return stored.credential;
  } catch { /* The launch hash can still authenticate the page. */ }
  return new URLSearchParams(location.hash.slice(1)).get('token');
}
const token = credential();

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

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function localize() {
  document.documentElement.lang = locale === 'zh' ? 'zh-CN' : 'en';
  document.title = copy.title + ' · AriadneBuddy';
  for (const node of document.querySelectorAll('[data-copy]')) node.textContent = copy[node.dataset.copy];
  get('campaign-close').hidden = window.parent === window;
}

function toast(message) { status.textContent = message; }

function openResearchDesk(taskId) {
  if (!taskId) return;
  if (window.parent !== window) {
    window.parent.postMessage({ type: 'ariadne:session', taskId }, location.origin);
  } else {
    location.href = `/research/session?task=${encodeURIComponent(taskId)}`;
  }
}

async function refreshList() {
  const { campaigns } = await api('');
  list.replaceChildren();
  if (campaigns.length === 0) {
    list.append(element('div', 'campaign-empty', copy.empty));
  }
  for (const campaign of campaigns) {
    const button = element('button', 'campaign-list-item');
    button.type = 'button';
    button.dataset.campaign = campaign.id;
    if (campaign.id === selected) button.setAttribute('aria-current', 'page');
    const meta = element('div', 'campaign-list-meta');
    meta.append(
      element('span', '', stageLabels[campaign.stage] ?? campaign.stage),
      element('span', '', copy.candidateCount.replace('{count}', String(campaign.candidateCount))),
      element('span', '', copy.usedJobs.replace('{used}', String(campaign.usedJobs)).replace('{max}', String(campaign.maxJobs))),
    );
    button.append(element('strong', '', campaign.title), meta);
    button.addEventListener('click', () => openCampaign(campaign.id));
    list.append(button);
  }
  if (selected === null && campaigns.length > 0) await openCampaign(campaigns[0].id);
}

async function openCampaign(id) {
  selected = id;
  const campaign = await api(`/${encodeURIComponent(id)}`);
  renderDetail(campaign);
  await refreshList();
  schedulePoll();
}

function renderDetail(campaign) {
  detail.replaceChildren();
  const head = element('div', 'campaign-detail-head');
  const titleBlock = element('div');
  titleBlock.append(element('h2', '', campaign.title));
  titleBlock.append(element('p', 'campaign-detail-sub', `${campaign.project.organism} · ${campaign.project.compoundClass} · ${campaign.project.enzymeRole}`));
  const actions = element('div', 'campaign-detail-actions');
  if (campaign.researchTaskId) {
    const desk = element('button', 'campaign-button', copy.openDesk);
    desk.type = 'button';
    desk.addEventListener('click', () => openResearchDesk(campaign.researchTaskId));
    actions.append(desk);
  }
  if (!['completed', 'cancelled'].includes(campaign.status)) {
    const start = element('button', 'campaign-button campaign-primary', copy.start);
    start.type = 'button';
    start.addEventListener('click', () => act(campaign.id, 'start'));
    actions.append(start);
  }
  if (campaign.status === 'running') {
    const pause = element('button', 'campaign-button', copy.pause);
    pause.type = 'button';
    pause.addEventListener('click', () => act(campaign.id, 'pause'));
    actions.append(pause);
  }
  if (!['completed', 'cancelled'].includes(campaign.status)) {
    const cancel = element('button', 'campaign-button campaign-quiet', copy.cancelCampaign);
    cancel.type = 'button';
    cancel.addEventListener('click', async () => {
      if (!window.confirm(copy.confirmCancel)) return;
      await act(campaign.id, 'cancel');
      toast(copy.cancelled);
    });
    actions.append(cancel);
  }
  head.append(titleBlock, actions);
  detail.append(head);

  const pill = element('span', 'campaign-pill', statusLabels[campaign.status] ?? campaign.status);
  pill.dataset.tone = campaign.status;
  const budget = element('div', 'campaign-budget');
  budget.append(
    pill,
    element('span', '', `${copy.stage}: ${stageLabels[campaign.stage] ?? campaign.stage}`),
    element('span', '', copy.usedJobs.replace('{used}', String(campaign.budget.usedJobs)).replace('{max}', String(campaign.budget.maxJobs))),
    element('span', '', `${copy.updated}: ${new Date(campaign.updatedAt).toLocaleString()}`),
  );
  detail.append(budget);
  if (campaign.error) detail.append(element('p', 'campaign-form-error', campaign.error));

  if (campaign.status === 'waiting' && campaign.openGate) {
    const gate = campaign.openGate;
    const gateCard = element('section', 'campaign-gate-card');
    gateCard.append(
      element('strong', '', `${copy.pendingGate} · ${stageLabels[gate.stage] ?? gate.stage}`),
      element('p', '', gate.message),
    );
    const reasonInput = document.createElement('input');
    reasonInput.type = 'text';
    reasonInput.placeholder = copy.gateReasonPlaceholder;
    gateCard.append(reasonInput);
    const gateActions = element('div', 'campaign-detail-actions');
    if (Array.isArray(gate.allowedActions) && gate.allowedActions.includes('approve')) {
      const approveBtn = element('button', 'campaign-button campaign-primary', copy.approveGate);
      approveBtn.type = 'button';
      approveBtn.addEventListener('click', () => respondGate(campaign.id, 'approve', reasonInput.value));
      gateActions.append(approveBtn);
    }
    if (Array.isArray(gate.allowedActions) && gate.allowedActions.includes('proceed_without_esm')) {
      const waiveBtn = element('button', 'campaign-button campaign-primary', copy.waiveEsmGate);
      waiveBtn.type = 'button';
      waiveBtn.addEventListener('click', () => respondGate(campaign.id, 'proceed_without_esm', reasonInput.value));
      gateActions.append(waiveBtn);
    }
    if (campaign.researchTaskId) {
      const reviewBtn = element('button', 'campaign-button', copy.openDesk);
      reviewBtn.type = 'button';
      reviewBtn.addEventListener('click', () => openResearchDesk(campaign.researchTaskId));
      gateActions.append(reviewBtn);
    }
    gateCard.append(gateActions);
    detail.append(gateCard);
  }

  const project = element('section', 'campaign-section');
  project.append(element('h3', '', copy.project));
  const projectLines = [
    `${copy.organism}: ${campaign.project.organism}`,
    `${copy.pathwayType}: ${campaign.project.pathwayType}`,
    `${copy.sourceCompartments}: ${campaign.project.sourceCompartments.join(', ')}`,
    `${copy.validation}: ${campaign.project.validationEndpoint ?? '—'}`,
  ];
  for (const line of projectLines) project.append(element('p', 'campaign-detail-sub', line));
  detail.append(project);

  const timeline = element('section', 'campaign-section');
  timeline.append(element('h3', '', copy.timeline));
  const stageGrid = element('div', 'campaign-timeline');
  for (const stage of campaign.stages) {
    const card = element('div', 'campaign-stage');
    const stagePill = element('span', 'campaign-stage-pill', statusLabels[stage.status] ?? stage.status);
    stagePill.dataset.tone = stage.status;
    card.append(element('strong', '', stageLabels[stage.stage] ?? stage.stage), stagePill);
    if (stage.summary) card.append(element('p', '', stage.summary));
    stageGrid.append(card);
  }
  timeline.append(stageGrid);
  detail.append(timeline);

  const candidates = element('section', 'campaign-section');
  candidates.append(element('h3', '', `${copy.candidates} (${String(campaign.candidates.length)})`));
  if (campaign.candidates.length === 0) candidates.append(element('p', 'campaign-empty', copy.noCandidates));
  else {
    const wrap = element('div', 'campaign-table-wrap');
    const table = element('table', 'campaign-table');
    const headRow = element('tr');
    for (const label of [copy.rank, copy.sequence, copy.score, copy.classification, copy.evidence]) headRow.append(element('th', '', label));
    table.append(headRow);
    for (const candidate of campaign.candidates) {
      const row = element('tr');
      row.append(
        element('td', '', String(candidate.rank)),
        element('td', '', candidate.sequenceId),
        element('td', '', candidate.score === undefined ? '—' : String(candidate.score)),
        element('td', '', candidate.classification ?? '—'),
        element('td', '', candidate.evidence.join('; ')),
      );
      table.append(row);
    }
    wrap.append(table);
    candidates.append(wrap);
  }
  detail.append(candidates);

  const decisions = element('section', 'campaign-section');
  decisions.append(element('h3', '', copy.decisions));
  if (campaign.decisions.length === 0) decisions.append(element('p', 'campaign-empty', copy.noDecisions));
  for (const decision of campaign.decisions) {
    const item = element('div', 'campaign-decision');
    item.append(element('strong', '', `${decision.kind} · ${decision.stage} · ${decision.summary}`));
    item.append(element('p', '', decision.rationale));
    decisions.append(item);
  }
  detail.append(decisions);

  const report = element('section', 'campaign-section');
  report.append(element('h3', '', copy.report));
  const card = element('div', 'campaign-report-card');
  card.append(element('p', '', campaign.report ? copy.reportReady : copy.reportPending));
  if (campaign.report) {
    const open = element('button', 'campaign-button campaign-primary', copy.openReport);
    open.type = 'button';
    open.addEventListener('click', () => openReport(campaign.id));
    card.append(open);
  }
  report.append(card);
  detail.append(report);
}

async function act(id, action) {
  try {
    if (action === 'cancel') await api(`/${encodeURIComponent(id)}/cancel`, { reason: 'Cancelled by researcher from Campaign workbench.' });
    else await api(`/${encodeURIComponent(id)}/${action}`, {});
    await openCampaign(id);
  } catch (error) { toast(error.message); }
}

async function respondGate(id, action, reason) {
  try {
    await api(`/${encodeURIComponent(id)}/gate`, { action, reason: reason?.trim() || undefined, resume: true });
    toast(copy.gateApplied);
    await openCampaign(id);
  } catch (error) { toast(error.message); }
}

async function openReport(id) {
  try {
    const report = await api(`/${encodeURIComponent(id)}/report`);
    currentReport = { id, ...report };
    get('report-content').textContent = report.markdown;
    reportDialog.showModal();
  } catch (error) { toast(error.message); }
}

function downloadText(filename, content, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

function schedulePoll() {
  clearTimeout(pollTimer);
  pollTimer = setTimeout(async () => {
    if (selected === null) return;
    try {
      const campaign = await api(`/${encodeURIComponent(selected)}`);
      renderDetail(campaign);
      if (campaign.status === 'running') schedulePoll();
      else await refreshList();
    } catch { /* Keep the last rendered state. */ }
  }, 2_000);
}

function projectFromForm() {
  const sources = get('campaign-sources').value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).map((line) => {
    const [title, doi, note] = line.split('|').map((part) => part.trim());
    return { title, doi: doi || undefined, note: note || undefined };
  });
  return {
    name: get('campaign-name').value.trim(),
    organism: get('campaign-organism').value.trim(),
    taxonomicScope: get('campaign-taxonomic-scope').value.trim() || undefined,
    compoundClass: get('campaign-compound-class').value.trim(),
    targetProduct: get('campaign-target-product').value.trim() || undefined,
    enzymeRole: get('campaign-enzyme-role').value.trim(),
    pathwayType: get('campaign-pathway-type').value,
    sourceCompartments: get('campaign-compartments').value.split(/[,，]/).map((entry) => entry.trim()).filter(Boolean),
    inputProteins: get('campaign-proteins').value.split(/\r?\n/).map((entry) => entry.trim()).filter(Boolean),
    queryHmm: get('campaign-query-hmm').value.trim(),
    referenceDir: get('campaign-reference-dir').value.trim(),
    sources,
    validationEndpoint: get('campaign-validation').value.trim() || undefined,
    synthesisMode: get('campaign-synthesis-mode')?.value || 'auto',
    autoApprove: get('campaign-auto-approve').checked,
    allowEsmWaiver: get('campaign-esm-waiver').checked,
    budget: { maxJobs: Number(get('campaign-max-jobs').value), maxWallMinutes: Number(get('campaign-max-wall').value) },
  };
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  formError.hidden = true;
  try {
    const campaign = await api('', { project: projectFromForm(), start: true });
    dialog.close();
    form.reset();
    selected = campaign.id;
    await refreshList();
    await openCampaign(campaign.id);
    toast(copy.created);
  } catch (error) {
    formError.textContent = error.message;
    formError.hidden = false;
  }
});

get('campaign-new').addEventListener('click', () => { formError.hidden = true; dialog.showModal(); });
get('campaign-cancel-form').addEventListener('click', () => dialog.close());
get('campaign-refresh').addEventListener('click', () => refreshList().catch((error) => toast(error.message)));
get('campaign-close').addEventListener('click', () => window.parent.postMessage({ type: 'ariadne:close-campaigns' }, location.origin));
get('report-close').addEventListener('click', () => reportDialog.close());
get('report-copy')?.addEventListener('click', async () => {
  if (!currentReport) return;
  try {
    await navigator.clipboard.writeText(currentReport.markdown);
    toast(copy.copied);
  } catch { toast(copy.failed); }
});
get('report-download-md')?.addEventListener('click', () => {
  if (!currentReport) return;
  downloadText(`${currentReport.id}-report.md`, currentReport.markdown, 'text/markdown;charset=utf-8');
});
get('report-download-json')?.addEventListener('click', () => {
  if (!currentReport) return;
  downloadText(`${currentReport.id}-report.json`, `${JSON.stringify(currentReport.json, null, 2)}\n`, 'application/json;charset=utf-8');
});

localize();
void refreshList()
  .then(() => selected === null ? undefined : openCampaign(selected))
  .catch((error) => toast(error.message));
