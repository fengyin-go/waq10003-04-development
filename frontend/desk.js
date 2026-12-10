// 现场路线图册入口脚本。
// 默认入口（无查询参数）保持原有行为：点击「查看沿线剖面」后才动态加载 ./profile.js，
// 仍渲染北岭步道的北坡、山脊、东谷三段。
//
// 草图模式（/desk.html?sketch=SK-W62[&version=第三版]）：
// 按实际选中草图的登记号 + 生效版本，按需 fetch public/profiles 下对应的剖面 JSON；
// 第一次加载被中断时展示「重试」，在原页面重新请求同一原件资源。

const openButton = document.querySelector('#open');
const retryButton = document.querySelector('#retry');
const statusEl = document.querySelector('#profile-status');
const profileEl = document.querySelector('#profile');
const contextEl = document.querySelector('#atlas-context');
const subtitleEl = document.querySelector('#atlas-subtitle');
const goQaLink = document.querySelector('#go-qa');

const RECEIPT_KEY = 'survey-station:profile-receipts';
const PENDING_QA_KEY = 'survey-station:pending-qa';

// 与 src/scenario/catalog.ts 的场景目录保持一致（图册页为独立原生页面）。
const SKETCH_ATLAS = {
  'SK-W62': {
    regNo: 'SK-W62',
    name: '沿线剖面核对草图',
    area: '西台测区',
    areaShort: '西台',
    originalQaNo: 'QACH-XT-2026-062',
    sameNameOther: { regNo: 'SK-B101', area: '北岭测区' },
    defaultVersion: 'v3',
    versions: {
      v1: { code: 'v1', label: '第一版', file: 'profile-SK-W62-v1.json' },
      v2: { code: 'v2', label: '第二版', file: 'profile-SK-W62-v2.json' },
      v3: { code: 'v3', label: '第三版', file: 'profile-SK-W62-v3.json', current: true },
    },
  },
  'SK-B101': {
    regNo: 'SK-B101',
    name: '沿线剖面核对草图',
    area: '北岭测区',
    areaShort: '北岭',
    originalQaNo: 'QACH-BL-2026-031',
    sameNameOther: { regNo: 'SK-W62', area: '西台测区' },
    defaultVersion: 'v3',
    versions: {
      v1: { code: 'v1', label: '第一版', file: 'profile-SK-B101-v1.json' },
      v2: { code: 'v2', label: '第二版', file: 'profile-SK-B101-v2.json' },
      v3: { code: 'v3', label: '第三版', file: 'profile-SK-B101-v3.json', current: true },
      v4: { code: 'v4', label: '第四版', file: 'profile-SK-B101-v4.json' },
    },
  },
};

const VERSION_ALIASES = {
  1: 'v1', 一: 'v1', 第一版: 'v1',
  2: 'v2', 二: 'v2', 第二版: 'v2',
  3: 'v3', 三: 'v3', 第三版: 'v3',
  4: 'v4', 四: 'v4', 第四版: 'v4',
};

function normalizeVersion(raw, spec) {
  if (!raw) return spec.defaultVersion;
  const text = String(raw).trim().toLowerCase();
  if (spec.versions[text]) return text;
  const plain = text.replace(/^v/, '');
  if (spec.versions[`v${plain}`]) return `v${plain}`;
  for (const [alias, code] of Object.entries(VERSION_ALIASES)) {
    if (text.includes(alias.toLowerCase()) && spec.versions[code]) return code;
  }
  return spec.defaultVersion;
}

function profileUrl(file) {
  // 页面位于站点根的 /desk.html（或带查询串），相对 profiles/ 解析到 /profiles/。
  return new URL(`profiles/${file}`, document.baseURI).href;
}

function recordReceipt(receipt) {
  try {
    const raw = window.localStorage.getItem(RECEIPT_KEY);
    const list = raw ? JSON.parse(raw) : [];
    list.push(receipt);
    window.localStorage.setItem(RECEIPT_KEY, JSON.stringify(list.slice(-100)));
  } catch {
    // 存储不可用不影响查看
  }
}

function writePendingQa(ctx) {
  try {
    window.localStorage.setItem(PENDING_QA_KEY, JSON.stringify(ctx));
  } catch {
    // ignore
  }
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function renderSketchContext(spec, version) {
  contextEl.hidden = false;
  contextEl.replaceChildren();

  const titleRow = el('div', 'context-title');
  titleRow.append(
    el('span', 'context-reg', spec.regNo),
    el('span', 'context-badge', spec.area),
    el('span', 'context-badge', spec.name),
    el('span', 'context-badge', `生效版本 ${version.label}`),
    el('span', 'context-badge same', `同名另一测区：${spec.sameNameOther.regNo}（${spec.sameNameOther.area}）`),
  );
  contextEl.append(titleRow);

  const line = el(
    'div',
    'context-line',
    `本页只核对实际选中的草图原件：登记号 ${spec.regNo}、测区 ${spec.area}、版本 ${version.label}（资源 ${version.file}）。`,
  );
  contextEl.append(line);

  const collision = el(
    'div',
    'context-collision',
    `受理补测按实际查阅并核对的草图登记号和生效版本办理；同名的 ${spec.sameNameOther.regNo}（${spec.sameNameOther.area}）不能顶替 ${spec.regNo}。`,
  );
  contextEl.append(collision);

  subtitleEl.textContent = `${spec.areaShort} · 按草图原件 ${spec.regNo} / ${version.label} 加载沿线剖面`;
}

function renderSketchProfile(artifact, resource) {
  const wrap = el('div', 'sketch-profile');
  wrap.dataset.sketchReg = artifact.sketchRegNo;
  wrap.dataset.version = artifact.versionCode;

  wrap.append(el('h2', null, artifact.title || `${artifact.surveyArea}沿线剖面`));

  const meta = el('p', 'sketch-meta');
  meta.append(
    el('span', null, `草图登记号：${artifact.sketchRegNo}`),
    el('span', null, `测区：${artifact.surveyArea}`),
    el('span', null, `草图名称：${artifact.sketchName}`),
    el('span', null, `版本：${artifact.versionLabel}`),
    artifact.datum ? el('span', null, `高程基准：${artifact.datum}`) : null,
  );
  wrap.append(meta);

  const list = el('ol', 'segment-list');
  for (const seg of artifact.segments || []) {
    const row = el('li', null);
    row.dataset.segment = seg.name;
    row.append(
      document.createTextNode(`${seg.name}：${seg.start} 至 ${seg.finish} ${seg.unit || '米'}`),
      seg.note ? document.createTextNode(`（${seg.note}）`) : null,
    );
    list.append(row);
  }
  wrap.append(list);

  const hasDetail = (artifact.segments || []).some(
    (seg) => seg.chainageFrom != null || seg.elevFrom != null,
  );
  if (hasDetail) {
    const table = el('table', 'segment-table');
    const thead = el('thead');
    const headRow = el('tr');
    for (const head of ['段名', '里程（米）', '高程起→止（米）', '注记']) {
      headRow.append(el('th', null, head));
    }
    thead.append(headRow);
    table.append(thead);
    const tbody = el('tbody');
    for (const seg of artifact.segments || []) {
      const tr = el('tr');
      tr.append(
        el('td', null, seg.name),
        el('td', null, `${seg.chainageFrom ?? '—'} → ${seg.chainageTo ?? '—'}`),
        el('td', null, `${seg.elevFrom ?? '—'} → ${seg.elevTo ?? '—'}`),
        el('td', null, seg.note || '—'),
      );
      tbody.append(tr);
    }
    table.append(tbody);
    wrap.append(table);
  }

  if (Array.isArray(artifact.reviewChecks) && artifact.reviewChecks.length) {
    const checks = el('ul', 'review-checks');
    for (const check of artifact.reviewChecks) checks.append(el('li', null, check));
    wrap.append(checks);
  }
  if (artifact.revisionNote) {
    wrap.append(el('p', 'revision-note', `版本说明：${artifact.revisionNote}`));
  }
  const resourceLine = el('p', 'resource-line');
  resourceLine.append(document.createTextNode('实际剖面资源：'));
  resourceLine.append(el('code', null, resource));
  wrap.append(resourceLine);

  profileEl.replaceChildren(wrap);
}

const query = new URLSearchParams(window.location.search);
const sketchParam = query.get('sketch');
const mode = sketchParam ? 'sketch' : 'default';
let current = null; // { spec, version, resource, attempts }
let loading = false;

if (mode === 'sketch') {
  const spec = SKETCH_ATLAS[String(sketchParam).trim().toUpperCase()];
  if (!spec) {
    contextEl.hidden = false;
    contextEl.append(el('div', 'context-line', `图册中没有登记编号为「${sketchParam}」的草图原件，无法从实际草图查看剖面。`));
    subtitleEl.textContent = `未登记草图：${sketchParam}`;
    statusEl.className = 'profile-status error';
    statusEl.textContent = '请返回外业草图，按测区检索后从 SK-W62 等已登记草图进入；不要使用同名他区草图顶替。';
    openButton.disabled = true;
  } else {
    const code = normalizeVersion(query.get('version'), spec);
    const version = spec.versions[code];
    current = { spec, version, code, resource: `profiles/${version.file}`, attempts: 0 };
    renderSketchContext(spec, version);
  }
}

async function loadSketchProfile() {
  if (!current || loading) return;
  loading = true;
  current.attempts += 1;
  const attempt = current.attempts;
  openButton.disabled = true;
  retryButton.hidden = true;
  profileEl.replaceChildren();
  statusEl.className = 'profile-status loading';
  statusEl.textContent = `正在加载 ${current.spec.regNo} ${current.version.label} 剖面资源（第 ${attempt} 次尝试）…`;
  try {
    const response = await fetch(profileUrl(current.version.file), { cache: 'no-store' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const artifact = await response.json();
    if (artifact.sketchRegNo !== current.spec.regNo || artifact.versionCode !== current.code) {
      throw new Error(
        `资源标注 ${artifact.sketchRegNo}/${artifact.versionCode} 与所选原件 ${current.spec.regNo}/${current.code} 不一致`,
      );
    }
    renderSketchProfile(artifact, current.resource);
    statusEl.className = 'profile-status ok';
    statusEl.textContent = `已在原页面打开${current.spec.area}原件：${current.spec.regNo} · ${current.version.label}，第 ${attempt} 次尝试加载成功${attempt > 1 ? '（首次加载中断，重试成功；中断请求不留档）' : ''}。`;
    recordReceipt({
      regNo: current.spec.regNo,
      versionCode: current.code,
      resource: current.resource,
      ok: true,
      attempts: attempt,
      at: new Date().toISOString(),
    });
    writePendingQa({
      sketchRegNo: current.spec.regNo,
      versionCode: current.code,
      versionLabel: current.version.label,
      profileResource: current.resource,
      attempts: attempt,
      loadedAt: new Date().toISOString(),
      source: 'atlas-desk',
    });
    goQaLink.href = `/?module=qacheck&sketch=${encodeURIComponent(current.spec.regNo)}&version=${encodeURIComponent(current.code)}&profile=${encodeURIComponent(current.resource)}`;
    goQaLink.hidden = false;
  } catch (error) {
    const message = error instanceof Error ? error.message : '网络错误';
    statusEl.className = 'profile-status error';
    statusEl.textContent = `剖面加载中断（${message}）。连接恢复后请点击「重试」，仍在本页面打开${current.spec.area} ${current.spec.regNo} ${current.version.label} 原件，不会改用同名的另一测区草图。`;
    retryButton.hidden = false;
    recordReceipt({
      regNo: current.spec.regNo,
      versionCode: current.code,
      resource: current.resource,
      ok: false,
      attempts: attempt,
      error: message,
      at: new Date().toISOString(),
    });
  } finally {
    loading = false;
    openButton.disabled = false;
  }
}

openButton.addEventListener('click', async () => {
  if (mode === 'sketch') {
    await loadSketchProfile();
    return;
  }
  // 默认入口：保持原有按需动态加载 profile.js 的行为与北岭三段渲染。
  const { renderProfile } = await import('./profile.js');
  statusEl.className = '';
  statusEl.textContent = '';
  renderProfile(profileEl);
});

retryButton.addEventListener('click', () => {
  void loadSketchProfile();
});
