import type { ParseResult, SceneNode } from './types';
import { ModelScene } from './ModelScene';
import OcctWorker from './occt.worker?worker';
import wasmUrl from 'occt-import-js/dist/occt-import-js.wasm?url';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { parseGlb } from './glb';
import { inspectModel, type MeshInspection } from './inspect';
import { downloadBlob, exportBinaryStl, exportGlb } from './exporters';

const stlLoader = new STLLoader();

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const viewport = $('viewport');
const emptyState = $('empty-state');
const dragOverlay = $('drag-overlay');
const loadingOverlay = $('loading-overlay');
const loadingText = $('loading-text');
const progressBar = $('progress-bar');
const toolbar = $('viewport-toolbar');
const statusbar = $('statusbar');
const fileInput = $<HTMLInputElement>('file-input');
const sampleSelect = $<HTMLSelectElement>('sample-select');

const sceneManager = new ModelScene(viewport);
let currentResult: ParseResult | null = null;
let currentFileName = '';
let currentFileSize = 0;
let currentBuffer: ArrayBuffer | null = null;
let currentInspection: MeshInspection | null = null;
let activeRequestId = 0;

function setLoading(visible: boolean, text = '', progress = 0.3) {
  loadingOverlay.hidden = !visible;
  if (text) loadingText.textContent = text;
  progressBar.style.width = `${Math.round(progress * 100)}%`;
}

function showError(message: string) {
  showToast(message, 'error');
}

function showToast(message: string, kind: 'error' | 'success' = 'error') {
  document.querySelectorAll('.toast').forEach((el) => el.remove());
  const box = document.createElement('div');
  box.className = `toast ${kind}`;
  box.textContent = message;
  document.body.appendChild(box);
  setTimeout(() => box.remove(), kind === 'success' ? 3000 : 5000);
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function computeDimensions(meshes: ParseResult['meshes']): string | undefined {
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  meshes.forEach((m) => {
    const p = m.positions;
    for (let i = 0; i < p.length; i += 3) {
      if (p[i] < minX) minX = p[i];
      if (p[i] > maxX) maxX = p[i];
      if (p[i + 1] < minY) minY = p[i + 1];
      if (p[i + 1] > maxY) maxY = p[i + 1];
      if (p[i + 2] < minZ) minZ = p[i + 2];
      if (p[i + 2] > maxZ) maxZ = p[i + 2];
    }
  });
  if (!Number.isFinite(minX) || !Number.isFinite(maxX)) return undefined;
  const fmt = (v: number) => (Math.abs(v) >= 0.1 || v === 0 ? v.toFixed(2) : v.toPrecision(3));
  return `${fmt(maxX - minX)} × ${fmt(maxY - minY)} × ${fmt(maxZ - minZ)}`;
}

function parseStl(buffer: ArrayBuffer, name: string): ParseResult {
  const geometry = stlLoader.parse(buffer);
  const posAttr = geometry.getAttribute('position');
  const normAttr = geometry.getAttribute('normal');
  const positions = new Float32Array(posAttr.array);
  const normals = normAttr ? new Float32Array(normAttr.array) : null;
  const solidName = name.replace(/\.[^.]+$/, '');
  const totalTriangles = Math.round(positions.length / 9);

  const result: ParseResult = {
    root: { name: solidName, path: solidName, meshIds: [0], children: [] },
    meshes: [{
      id: 0,
      name: solidName,
      color: [0.72, 0.76, 0.82],
      positions,
      normals,
      indices: null,
      brepFaces: [],
    }],
    partCount: 1,
    totalTriangles,
    dimensions: computeDimensions([{ positions } as ParseResult['meshes'][number]]),
  };
  geometry.dispose();
  return result;
}

async function loadBuffer(buffer: ArrayBuffer, name: string, size: number) {
  const requestId = ++activeRequestId;
  currentBuffer = buffer;
  emptyState.hidden = true;
  statusbar.hidden = false;
  toolbar.hidden = false;
  $('status-file').textContent = `${name} · ${formatBytes(size)}`;
  $('status-stats').textContent = '解析中…';
  $('model-meta').innerHTML = '<div class="meta-empty">解析中…</div>';
  $('tree-container').innerHTML = '<div class="tree-empty">解析中…</div>';
  setLoading(true, '正在读取文件…', 0.15);

  const ext = name.split('.').pop()?.toLowerCase() || 'step';
  const isStl = ext === 'stl';
  const isGlb = ext === 'glb';
  $('deflection-row').hidden = isStl || isGlb;
  $('smooth-row').hidden = !isStl;
  $<HTMLInputElement>('toggle-smooth').checked = false;

  if (isGlb) {
    setLoading(true, '正在解析 GLB 场景与材质…', 0.5);
    try {
      const result = await parseGlb(buffer, name);
      if (requestId !== activeRequestId) return;
      setLoading(false);
      currentResult = result;
      currentFileName = name;
      currentFileSize = size;
      renderModel();
    } catch (err) {
      setLoading(false);
      showError(`GLB 解析失败：${err instanceof Error ? err.message : String(err)}`);
    }
    return;
  }

  if (isStl) {
    setLoading(true, '正在解析 STL 三角网格…', 0.5);
    await new Promise((r) => setTimeout(r, 30));
    try {
      const result = parseStl(buffer, name);
      if (requestId !== activeRequestId) return;
      setLoading(false);
      currentResult = result;
      currentFileName = name;
      currentFileSize = size;
      renderModel();
      showToast('STL 不含颜色与材质，可在左侧「显示颜色」中更换外观', 'success');
    } catch (err) {
      showError(`STL 解析失败：${err instanceof Error ? err.message : String(err)}`);
    }
    return;
  }

  const worker = new OcctWorker();

  const timeoutId = window.setTimeout(() => {
    worker.terminate();
    showError('解析超时（超过 45 秒），请尝试在左侧将「网格精度」切换为「快速」后重新打开。');
  }, 45000);

  worker.onmessage = (e: MessageEvent) => {
    if (requestId !== activeRequestId) return;
    const msg = e.data;
    if (msg.type === 'status') {
      setLoading(true, msg.text, 0.55);
    } else if (msg.type === 'done') {
      window.clearTimeout(timeoutId);
      setLoading(false);
      currentResult = msg.payload as ParseResult;
      currentResult.dimensions = computeDimensions(currentResult.meshes);
      currentFileName = name;
      currentFileSize = size;
      renderModel();
      worker.terminate();
    } else if (msg.type === 'error') {
      window.clearTimeout(timeoutId);
      worker.terminate();
      showError(msg.error);
    }
  };

  worker.onerror = (err: ErrorEvent) => {
    window.clearTimeout(timeoutId);
    worker.terminate();
    showError(`解析线程异常：${err.message || 'WASM 加载失败'}`);
  };

  progressBar.style.width = '35%';
  const linearDeflection = Number($<HTMLSelectElement>('deflection-select').value) || 0.005;
  const bufferCopy = buffer.slice(0);
  worker.postMessage(
    { id: requestId, buffer: bufferCopy, extension: ext, linearDeflection, wasmUrl },
    [bufferCopy],
  );
}

async function loadFile(file: File) {
  if (file.size === 0) return showError('文件为空。');
  if (file.size > 300 * 1024 * 1024) return showError('文件超过 300MB，浏览器内存可能不足。');
  const buffer = await file.arrayBuffer();
  await loadBuffer(buffer, file.name, file.size);
}

function renderModel() {
  if (!currentResult) return;
  if (!currentResult.dimensions) {
    currentResult.dimensions = computeDimensions(currentResult.meshes);
  }
  sceneManager.loadModel(currentResult);
  $('status-stats').textContent = `${currentResult.partCount} 个网格 · ${currentResult.totalTriangles.toLocaleString()} 个三角面`;
  $('model-meta').innerHTML = `
    <div class="meta-row"><span>文件名</span><strong title="${currentFileName}">${currentFileName}</strong></div>
    <div class="meta-row"><span>文件大小</span><strong>${formatBytes(currentFileSize)}</strong></div>
    <div class="meta-row"><span>网格数量</span><strong>${currentResult.partCount}</strong></div>
    <div class="meta-row"><span>三角面数</span><strong>${currentResult.totalTriangles.toLocaleString()}</strong></div>
    ${currentResult.dimensions ? `<div class="meta-row"><span>包围盒尺寸</span><strong>${currentResult.dimensions}</strong></div>` : ''}
  `;

  currentInspection = inspectModel(currentResult);
  const summaryEl = $('inspection-summary');
  const detailEl = $('inspection-detail');
  $('inspection-section').hidden = false;
  const issues: string[] = [];
  if (currentInspection.invalidVertices > 0) issues.push(`${currentInspection.invalidVertices} 个异常坐标`);
  if (currentInspection.degenerateTriangles > 0) issues.push(`${currentInspection.degenerateTriangles} 个退化三角形`);
  if (currentInspection.boundaryEdges > 0) issues.push(`${currentInspection.boundaryEdges} 条边界开放边`);
  if (currentInspection.nonManifoldEdges > 0) issues.push(`${currentInspection.nonManifoldEdges} 条非流形边`);

  if (currentInspection.isWatertight) {
    summaryEl.className = 'inspect-summary ok';
    summaryEl.textContent = '✓ 封闭网格（无开放边）';
    detailEl.textContent = '未发现退化三角形或异常坐标，可用于常规切片与网格导出。';
  } else {
    summaryEl.className = 'inspect-summary warn';
    summaryEl.textContent = issues.length > 0 ? `⚠ 存在 ${issues.length} 类网格问题` : '⚠ 未通过封闭检查';
    detailEl.textContent = issues.length > 0 ? `${issues.join('；')}。` : '';
  }
  buildTree(currentResult.root);
}

function buildTree(root: SceneNode) {
  const container = $('tree-container');
  container.innerHTML = '';
  const ul = document.createElement('ul');
  ul.className = 'tree-root';
  ul.appendChild(createTreeNode(root, 0));
  container.appendChild(ul);
}

function createTreeNode(node: SceneNode, depth: number): HTMLLIElement {
  const li = document.createElement('li');
  const row = document.createElement('div');
  row.className = 'tree-row';
  row.style.paddingLeft = `${depth * 14 + 6}px`;

  const hasChildren = node.children.length > 0;
  const toggle = document.createElement('span');
  toggle.className = 'tree-toggle';
  toggle.textContent = hasChildren ? '▾' : '·';
  row.appendChild(toggle);

  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.checked = true;
  checkbox.title = '显示/隐藏该节点及子零件';
  row.appendChild(checkbox);

  const label = document.createElement('span');
  label.className = 'tree-label';
  label.textContent = node.name;
  label.title = node.name;
  row.appendChild(label);

  const count = document.createElement('span');
  count.className = 'tree-count';
  const totalMeshes = countMeshes(node);
  if (totalMeshes > 0) count.textContent = String(totalMeshes);
  row.appendChild(count);

  let childList: HTMLUListElement | null = null;
  if (hasChildren) {
    childList = document.createElement('ul');
    childList.className = 'tree-children';
    node.children.forEach((c) => childList!.appendChild(createTreeNode(c, depth + 1)));
  }

  toggle.addEventListener('click', () => {
    if (!childList) return;
    const collapsed = childList.classList.toggle('collapsed');
    toggle.textContent = collapsed ? '▸' : '▾';
  });

  checkbox.addEventListener('change', () => {
    if (!currentResult) return;
    sceneManager.setNodeVisibility(node, checkbox.checked);
    childList?.querySelectorAll<HTMLInputElement>('input[type="checkbox"]').forEach((cb) => {
      cb.checked = checkbox.checked;
    });
  });

  row.addEventListener('click', (e) => {
    if (e.target !== checkbox && e.target !== toggle) {
      row.classList.toggle('selected');
    }
  });

  li.appendChild(row);
  if (childList) li.appendChild(childList);
  return li;
}

function countMeshes(node: SceneNode): number {
  return node.meshIds.length + node.children.reduce((sum, c) => sum + countMeshes(c), 0);
}

// 事件绑定
$('open-btn').addEventListener('click', () => fileInput.click());
$('empty-open-btn').addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', () => {
  const file = fileInput.files?.[0];
  if (file) void loadFile(file);
  fileInput.value = '';
});

sampleSelect.addEventListener('change', async () => {
  const name = sampleSelect.value;
  if (!name) return;
  setLoading(true, '正在加载示例模型…', 0.2);
  try {
    const url = new URL(`./sample-models/${name}`, window.location.href).href;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`加载失败 (HTTP ${res.status})`);
    const buf = await res.arrayBuffer();
    await loadBuffer(buf, name, buf.byteLength);
  } catch (err) {
    showError(err instanceof Error ? err.message : String(err));
  }
});

const wrap = $('viewport-wrap');
let dragDepth = 0;
wrap.addEventListener('dragenter', (e) => {
  e.preventDefault();
  dragDepth += 1;
  dragOverlay.classList.add('visible');
});
wrap.addEventListener('dragover', (e) => e.preventDefault());
wrap.addEventListener('dragleave', (e) => {
  e.preventDefault();
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) dragOverlay.classList.remove('visible');
});
wrap.addEventListener('drop', (e) => {
  e.preventDefault();
  dragDepth = 0;
  dragOverlay.classList.remove('visible');
  const file = e.dataTransfer?.files?.[0];
  if (file) void loadFile(file);
});

$('render-mode').addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest('button');
  if (!btn) return;
  $('render-mode').querySelectorAll('button').forEach((b) => b.classList.remove('active'));
  btn.classList.add('active');
  sceneManager.setRenderMode(btn.dataset.mode as 'solid' | 'wireframe' | 'overlay');
});

$('toggle-grid').addEventListener('change', (e) => sceneManager.setGridVisible((e.target as HTMLInputElement).checked));
$('toggle-axes').addEventListener('change', (e) => sceneManager.setAxesVisible((e.target as HTMLInputElement).checked));

$('deflection-select').addEventListener('change', () => {
  const ext = currentFileName.split('.').pop()?.toLowerCase();
  if (currentBuffer && currentFileName && ext !== 'stl' && ext !== 'glb') {
    void loadBuffer(currentBuffer, currentFileName, currentFileSize);
  }
});

$('toggle-smooth').addEventListener('change', (e) => {
  sceneManager.setSmoothShading((e.target as HTMLInputElement).checked);
});

function baseFileName() {
  return currentFileName.replace(/\.[^.]+$/, '') || 'model';
}

$('export-stl-btn').addEventListener('click', () => {
  if (!currentResult) return;
  if (sceneManager.hasColoredMaterials()) {
    $('stl-export-modal').hidden = false;
    return;
  }
  doExportStl();
});

function doExportStl() {
  if (!currentResult) return;
  $('stl-export-modal').hidden = true;
  const visibleOnly = $<HTMLInputElement>('export-visible-only').checked;
  try {
    const { blob, triangleCount } = exportBinaryStl(sceneManager.getExportRoot(visibleOnly));
    downloadBlob(blob, `${baseFileName()}.stl`);
    showToast(`已导出 STL（${triangleCount.toLocaleString()} 面）· 不含颜色贴图，保留外观请用 GLB`, 'success');
  } catch (err) {
    showToast(`导出 STL 失败：${err instanceof Error ? err.message : String(err)}`);
  }
}

function closeStlModal() {
  $('stl-export-modal').hidden = true;
}
$('stl-export-close').addEventListener('click', closeStlModal);
$('stl-export-cancel').addEventListener('click', closeStlModal);
$('stl-export-confirm').addEventListener('click', doExportStl);
$('stl-export-instead-glb').addEventListener('click', () => {
  closeStlModal();
  void doExportGlb();
});
$('stl-export-modal').addEventListener('click', (e) => {
  if (e.target === $('stl-export-modal')) closeStlModal();
});

$('color-swatches').addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('.swatch');
  if (!btn) return;
  $('color-swatches').querySelectorAll('.swatch').forEach((el) => el.classList.remove('active'));
  btn.classList.add('active');
  sceneManager.setOverrideColor(btn.dataset.color || null);
});

$('custom-color').addEventListener('input', (e) => {
  const hex = (e.target as HTMLInputElement).value;
  $('color-swatches').querySelectorAll('.swatch').forEach((el) => el.classList.remove('active'));
  sceneManager.setOverrideColor(hex);
});

async function doExportGlb() {
  if (!currentResult) return;
  const btn = $<HTMLButtonElement>('export-glb-btn');
  const visibleOnly = $<HTMLInputElement>('export-visible-only').checked;
  btn.disabled = true;
  try {
    const root = sceneManager.getExportRoot(visibleOnly);
    sceneManager.restoreMaterials();
    const blob = await exportGlb(root);
    downloadBlob(blob, `${baseFileName()}.glb`);
    showToast(`已导出 GLB（保留颜色与材质，${formatBytes(blob.size)}）`, 'success');
  } catch (err) {
    showToast(`导出 GLB 失败：${err instanceof Error ? err.message : String(err)}`);
  } finally {
    btn.disabled = false;
  }
}

$('export-glb-btn').addEventListener('click', () => {
  void doExportGlb();
});

toolbar.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest('button');
  if (!btn) return;
  const view = btn.dataset.view as 'iso' | 'front' | 'top' | 'side' | undefined;
  if (view) sceneManager.setView(view);
});

$('fit-btn').addEventListener('click', () => sceneManager.fitToView());
$('reset-btn').addEventListener('click', () => sceneManager.setView('iso'));
$('screenshot-btn').addEventListener('click', () => {
  const a = document.createElement('a');
  a.href = sceneManager.screenshot();
  a.download = `${currentFileName.replace(/\.[^.]+$/, '') || 'model'}.png`;
  a.click();
});

const creditsModal = $('credits-modal');
$('credits-btn').addEventListener('click', () => { creditsModal.hidden = false; });
$('credits-close').addEventListener('click', () => { creditsModal.hidden = true; });
creditsModal.addEventListener('click', (e) => {
  if (e.target === creditsModal) creditsModal.hidden = true;
});

$('expand-all').addEventListener('click', () => {
  document.querySelectorAll('.tree-children').forEach((el) => el.classList.remove('collapsed'));
  document.querySelectorAll('.tree-toggle').forEach((el) => { if (el.textContent === '▸') el.textContent = '▾'; });
});
$('collapse-all').addEventListener('click', () => {
  document.querySelectorAll('.tree-children').forEach((el) => el.classList.add('collapsed'));
  document.querySelectorAll('.tree-toggle').forEach((el) => { if (el.textContent === '▾') el.textContent = '▸'; });
});

window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
  if (e.key.toLowerCase() === 'f') sceneManager.fitToView();
  if (e.key.toLowerCase() === 'r') sceneManager.setView('iso');
});
