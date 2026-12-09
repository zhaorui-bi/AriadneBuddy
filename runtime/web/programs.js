const strings = {
  en: {
    eyebrow: 'Eukaryotic biosynthesis discovery',
    title: 'Discovery Programs',
    description: 'Choose a research program, preserve the right evidence, and move from genome mining to an experimentally testable mechanism.',
    close: 'Back to chat',
    roadmapTitle: 'Three-stage discovery roadmap',
    roadmapDescription: 'From auditable mining breadth to precise nomination and a computation–experiment loop.',
    programsTitle: 'Research programs',
    programsDescription: 'Start with the program closest to the biological question. The agent will confirm missing inputs before compute.',
    principlesTitle: 'Evidence rules',
    copied: 'Research prompt copied to the clipboard.',
    copyFailed: 'Could not copy automatically. Select the prompt from the program card and copy it manually.',
    opened: 'Research prompt sent to Chat.',
    standalone: 'Prompt copied. Open Chat and paste it to continue.',
    copy: 'Copy prompt',
    use: 'Use in Chat',
    stages: [
      ['Auditable mining', 'Build or reuse a traceable enzyme reference set, retrieve candidates at scale, and retain every score and input fingerprint.', 'Stage 01 · Discovery breadth'],
      ['Sequence–structure screening', 'Combine sequence semantics with fold and pocket conservation to prioritize low-similarity candidates without merging the evidence channels.', 'Stage 02 · Precision nomination'],
      ['Multi-agent closed loop', 'Turn domain knowledge into literature, hypothesis, pathway, nomination, experiment, and validation artifacts with human gates.', 'Stage 03 · Mechanism and validation'],
    ],
    principles: [
      'A nominated candidate is not a demonstrated enzyme.',
      'Keep host and symbiont sequences separately attributed.',
      'Do not assume a non-clustered pathway has a biosynthetic gene cluster.',
      'Report sequence, structure, genomic context, and experimental evidence separately.',
      'Retain negative results and “new enzyme, known product” findings.',
    ],
  },
  zh: {
    eyebrow: '真核生物生物合成发现',
    title: '研究发现计划',
    description: '选择研究计划，保留正确的证据链，从基因组挖掘推进到可实验验证的机制假说。',
    close: '返回对话',
    roadmapTitle: '三阶段发现路线',
    roadmapDescription: '从可审计的批量挖掘，到精准候选提名，再到计算与实验协同的发现闭环。',
    programsTitle: '研究计划',
    programsDescription: '从最接近生物学问题的计划开始。智能体会在启动计算前确认缺失的输入。',
    principlesTitle: '证据规则',
    copied: '研究提示词已复制到剪贴板。',
    copyFailed: '无法自动复制。请从计划卡片中手动选择并复制提示词。',
    opened: '研究提示词已发送到对话。',
    standalone: '提示词已复制。打开对话并粘贴以继续。',
    copy: '复制提示词',
    use: '在对话中使用',
    stages: [
      ['可审计批量挖掘', '建立或复用可追溯的酶参照集，批量检索候选，并保留每个得分与输入指纹。', '阶段 01 · 发现广度'],
      ['序列—结构双通道筛选', '联合序列语义与折叠、口袋保守性，优先提名低相似候选，但不混淆不同证据通道。', '阶段 02 · 精准提名'],
      ['多智能体发现闭环', '把领域知识转化为文献、假说、途径、提名、实验和验证产物，并在关键节点由研究者决策。', '阶段 03 · 机制与验证'],
    ],
    principles: [
      '候选提名不等于酶功能已经验证。',
      '宿主与共生生物序列必须分别标注来源。',
      '非簇途径不能假定存在生物合成基因簇。',
      '序列、结构、基因组上下文和实验证据应分开报告。',
      '保留阴性结果与“新酶旧产物”等发现。',
    ],
  },
};

const programs = [
  {
    id: 'clustered-core-enzyme',
    tag: 'PKS / TPS',
    title: ['Clustered core enzymes', '成簇核心酶'],
    description: ['Discover biosynthetic PKS, TPS, or related core enzymes across eukaryotic genomes while preserving cluster and reference evidence.', '在真核生物基因组中发现 PKS、TPS 等生物合成核心酶，并保留基因簇与参照证据。'],
    inputs: [['Genome or transcriptome', '基因组或转录组'], ['Query HMM', '查询 HMM'], ['Reference set', '参照集']],
    prompt: `Help me plan a clustered core-enzyme discovery study for [organism or taxonomic scope]. The target is [PKS/TPS/other] involved in [compound class]. Available inputs are [FASTA/HMM/reference paths]. Build a discovery_profile and evidence_plan, distinguish sequence-semantics from structure evidence, identify missing references, and prepare the literature and hypothesis artifacts before any compute. Do not treat sequence matches as demonstrated enzyme function.`,
  },
  {
    id: 'nonclustered-post-modification',
    tag: 'P450 / GT / MT / AT',
    title: ['Non-clustered post-modification', '非簇后修饰酶'],
    description: ['Resolve late pathway steps such as oxidation, glycosylation, methylation, or acylation without assuming a biosynthetic gene cluster.', '解析氧化、糖基化、甲基化或酰基化等后途径步骤，不假定存在生物合成基因簇。'],
    inputs: [['Target product', '目标产物'], ['Host and symbiont data', '宿主与共生生物数据'], ['Pathway evidence', '途径证据']],
    prompt: `Help me investigate a non-clustered post-modification step in [organism] leading to [product]. The candidate enzyme class is [P450/GT/MT/AT/other], and the known precursor is [precursor]. Available evidence and files are [list]. Build a discovery_profile and multi-evidence plan covering sequence, structure, expression, genomic context, and experimental validation. Keep host and symbiont provenance separate, and do not invent cluster membership.`,
  },
  {
    id: 'cross-kingdom-symbiosis',
    tag: 'Host + symbiont',
    title: ['Cross-kingdom symbiosis', '跨界共生途径'],
    description: ['Test whether an animal host and its algal, bacterial, or fungal symbionts contribute different steps to one natural product.', '检验动物宿主与藻类、细菌或真菌共生体是否分别参与同一天然产物的不同步骤。'],
    inputs: [['Host assembly', '宿主组装'], ['Symbiont assembly', '共生生物组装'], ['Expression context', '表达背景']],
    prompt: `Help me resolve a possible cross-kingdom biosynthetic partnership for [compound] in [host organism] and [symbiont]. Available assemblies, transcriptomes, and experiments are [list]. Build a discovery_profile that separates host and symbiont source compartments, identify which pathway steps each source could support, and design evidence that would distinguish host synthesis, symbiont synthesis, and collaboration. Preserve uncertainty until experimental confirmation.`,
  },
  {
    id: 'broad-mining',
    tag: 'Taxonomic survey',
    title: ['Auditable broad mining', '可审计普查挖掘'],
    description: ['Establish what enzyme families exist across a taxonomic set and produce a reproducible candidate inventory with negative results.', '盘点特定类群中存在的酶家族，产出可复现的候选清单，并保留阴性结果。'],
    inputs: [['Multiple assemblies', '多个组装'], ['Enzyme references', '酶参照序列'], ['Taxonomic metadata', '分类元数据']],
    prompt: `Help me design an auditable broad-mining campaign for [enzyme family] across [taxonomic set]. Inputs are [assemblies and references]. Define the reference-set fingerprint, HMM and threshold strategy, quality control, taxonomic provenance, candidate inventory, and metrics for nominated/evaluated denominators. Report negative and redundant findings, and distinguish new sequences from new functions or products.`,
  },
  {
    id: 'mechanism-validation',
    tag: 'Gene–enzyme–product',
    title: ['Mechanism validation', '机制验证'],
    description: ['Turn an existing candidate list into gene–enzyme–reaction–product evidence through expression, assays, and product confirmation.', '通过表达、酶活实验和产物确认，把现有候选清单推进为基因—酶—反应—产物证据。'],
    inputs: [['Candidate list', '候选清单'], ['Pathway hypothesis', '途径假说'], ['Experimental records', '实验记录']],
    prompt: `Help me turn the existing candidates in [file] into a mechanism-validation plan for [product] in [organism]. The current pathway hypothesis is [summary]. Propose candidate-specific expression systems, constructs, assays, controls, and decision criteria, then define validation records that separate measurements from interpretation. Do not upgrade a computational nomination to functional evidence without experimental support.`,
  },
];

function preference() {
  try { if (localStorage.getItem('ariadne-locale') === 'zh') return 'zh'; } catch { /* Use English by default. */ }
  return 'en';
}

const locale = preference();
const copy = strings[locale];
const localized = (values) => values[Number(locale === 'zh')];
const get = (id) => document.getElementById(id);
const status = get('program-status');

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function renderRoadmap() {
  const grid = get('program-roadmap-grid');
  grid.replaceChildren(...copy.stages.map(([title, description, label], index) => {
    const card = element('article', 'program-stage');
    card.dataset.step = String(index + 1).padStart(2, '0');
    card.append(element('h3', '', title), element('p', '', description), element('small', '', label));
    return card;
  }));
}

function renderPrinciples() {
  get('program-principles-list').replaceChildren(...copy.principles.map((text) => element('li', '', text)));
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = element('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.append(area);
    area.select();
    const copied = document.execCommand('copy');
    area.remove();
    return copied;
  }
}

function programCard(program) {
  const card = element('article', 'program-card');
  const head = element('div', 'program-card-head');
  head.append(element('h3', '', localized(program.title)), element('span', 'program-tag', program.tag));
  const inputs = element('div', 'program-inputs');
  inputs.append(...program.inputs.map((values) => element('span', '', localized(values))));
  const actions = element('div', 'program-card-actions');
  const copyButton = element('button', 'program-button', copy.copy);
  copyButton.type = 'button';
  copyButton.addEventListener('click', async () => {
    status.textContent = await copyText(program.prompt) ? copy.copied : copy.copyFailed;
  });
  const useButton = element('button', 'program-button program-primary', copy.use);
  useButton.type = 'button';
  useButton.addEventListener('click', async () => {
    if (window.parent !== window) {
      window.parent.postMessage({ type: 'ariadne:use-research-prompt', prompt: program.prompt }, location.origin);
      status.textContent = copy.opened;
      return;
    }
    status.textContent = await copyText(program.prompt) ? copy.standalone : copy.copyFailed;
  });
  actions.append(copyButton, useButton);
  card.append(head, element('p', '', localized(program.description)), inputs, actions);
  return card;
}

function localize() {
  document.documentElement.lang = locale === 'zh' ? 'zh-CN' : 'en';
  document.title = copy.title + ' · AriadneBuddy';
  for (const node of document.querySelectorAll('[data-copy]')) node.textContent = copy[node.dataset.copy];
  get('program-close').hidden = window.parent === window;
  renderRoadmap();
  renderPrinciples();
  get('program-grid').replaceChildren(...programs.map(programCard));
}

get('program-close').addEventListener('click', () => {
  window.parent.postMessage({ type: 'ariadne:close-programs' }, location.origin);
});

localize();
