/* ================= 外部资源站 / 地图 / 投影 ================= */
import { h, toastErr, toastOk, badge, modal, fmtBytes } from '../ui.js';
import { state, api, patchSettings } from '../state.js';
import { buildSchematicMesh, createVoxelViewer } from '../voxel3d.js';

const SITES = {
  curseforge: { name: 'CurseForge', url: 'https://cn-curseforge.com/', search: 'https://www.curseforge.com/minecraft/search?search=', color: '#f16436', logo: '/assets/sites/curseforge.svg', tags: ['模组', '整合包', '地图', '材质'] },
  modrinth: { name: 'Modrinth', url: 'https://modrinth.com/', search: 'https://modrinth.com/mods?q=', color: '#1bd96a', logo: '/assets/sites/modrinth.png', tags: ['模组', '整合包', '材质', '光影'] },
  planet: { name: 'Planet Minecraft', url: 'https://www.planetminecraft.com/', search: 'https://www.planetminecraft.com/projects/?keywords=', color: '#4f9dff', logo: '/assets/sites/planet.png', tags: ['地图', '皮肤', '建筑'] },
  mczw: { name: '我的世界中文站', url: 'https://www.minecraftzw.com/', search: 'https://www.minecraftzw.com/?s=', color: '#ff9f43', logo: '/assets/sites/mczw.png', tags: ['地图', '模组', '材质', '整合包'] },
  resourcepack: { name: 'ResourcePack.net', url: 'https://resourcepack.net/', search: 'https://resourcepack.net/?s=', color: '#b06cff', logo: '/assets/sites/resourcepack.png', tags: ['材质', '资源包'] },
  minecraftmaps: { name: 'Minecraft Maps', url: 'https://www.minecraftmaps.com/', search: 'https://www.minecraftmaps.com/?s=', color: '#46d18a', logo: '/assets/sites/minecraftmaps.png', tags: ['地图', '冒险', '跑酷'] },
  shadersmods: { name: 'ShadersMods', url: 'https://shadersmods.com/shaderpacks/', search: 'https://shadersmods.com/?s=', color: '#4cc2ff', logo: '/assets/sites/shadersmods.png', tags: ['光影', 'Shader'] },
  mcimg: { name: '拾木空间 MCIMG', url: 'https://www.mcimg.com/', search: 'https://www.mcimg.com/?q=', color: '#ffc857', logo: '/assets/credits/mcimg.png', tags: ['投影', '蓝图', '建筑'] },
  pixelmap: { name: '像素茶艺地图站', url: 'https://goto.pixelmap.cc/maps', search: 'https://goto.pixelmap.cc/maps?search=', color: '#61d6ff', logo: '/assets/credits/pixelmap.png', tags: ['地图', '冒险', '跑酷', '建筑'] },
};

const MODES = {
  maps: {
    title: '地图下载',
    sub: '在像素茶艺地图站找地图和建筑作品；下载时按文件类型自动放进 saves 或 schematics。',
    sites: ['pixelmap', 'minecraftmaps', 'planet', 'curseforge', 'mczw'],
    folder: 'saves',
  },
  schematics: {
    title: '投影下载',
    sub: '寻找 Litematica / 蓝图投影，下载后放进当前实例的 schematics 文件夹。',
    sites: ['mcimg', 'planet', 'mczw', 'curseforge'],
    folder: 'schematics',
  },
  sources: {
    title: '资源站',
    sub: 'CurseForge、Modrinth、Planet Minecraft、中文站、材质、地图、光影与投影站点入口。',
    sites: Object.keys(SITES),
  },
};

let view = null;
let ctxRef = null;
let mode = 'sources';
let query = '';
let directUrl = '';
let directSource = 'mczw';
let directQuery = '';
let directItems = [];
let directLoading = false;
let directError = '';
let directPage = 1;
let directHasMore = false;
let directTotal = 0;
let lastMode = '';
let pendingAuto = false;

const DIRECT_SOURCES = {
  maps: [['pixelmap', '像素茶艺地图站']],
  schematics: [['mcimg', '拾木空间 MCIMG']],
  sources: [['pixelmap', '像素茶艺地图站'], ['mcimg', '拾木空间 MCIMG'], ['mczw', '我的世界中文站'], ['resourcepack', 'ResourcePack.net'], ['shadersmods', 'ShadersMods']],
};

async function importLocalFile(file) {
  const inst = instance();
  if (!inst) { toastErr('没有实例', '请先创建一个实例'); return; }
  if (!file) return;
  try {
    const buf = await file.arrayBuffer();
    const r = await api(`/api/instances/${inst.id}/import-file`, {
      method: 'POST', body: buf,
      headers: {
        'x-filename': encodeURIComponent(file.name || 'archive.zip'),
        'x-kind': mode === 'schematics' ? 'schematic' : 'map',
        'Content-Type': 'application/octet-stream',
      },
    });
    toastOk('已导入实例', `${r.files || 0} 个文件${r.backup ? ' · 原存档已自动备份为 ' + String(r.backup).split(/[\\/]/).pop() : ''}`);
  } catch (e) { toastErr('导入失败', e.message); }
}

async function searchDirect(reset = true) {
  if (directLoading) return;
  const page = reset ? 1 : directPage + 1;
  directLoading = true;
  directError = '';
  if (reset) {
    directItems = [];
    directPage = 1;
    directHasMore = false;
    directTotal = 0;
  }
  if (view) renderPage();
  try {
    const r = await api(`/api/webresources/search?source=${encodeURIComponent(directSource)}&q=${encodeURIComponent(directQuery)}&page=${page}`);
    const items = r.items || [];
    directItems = reset ? items : [...directItems, ...items];
    directPage = Number(r.page) || page;
    directHasMore = r.hasMore === true;
    directTotal = Number(r.total) || directItems.length;
    if (r.external && r.externalUrl) directError = '该站点没有公开 API，可打开外部搜索。';
    else if (r.error) directError = r.error;
  } catch (e) {
    if (reset) directItems = [];
    directHasMore = false;
    directError = e.message;
  } finally {
    directLoading = false;
    renderPage();
  }
}

async function downloadResult(item) {
  const inst = instance();
  if (!inst) { toastErr('没有实例', '请先创建一个实例'); return; }
  const dl = (item.downloads || []).find((d) => d.direct);
  if (!dl) { openExternal(item.url); return; }
  const kind = dl.kind || (mode === 'schematics' ? 'schematic' : 'map');
  let ext = '';
  try {
    const p = decodeURIComponent(new URL(dl.url).pathname);
    ext = p.slice(p.lastIndexOf('.'));
  } catch { /* ignore */ }
  const filename = /^\.[a-z0-9]{1,8}$/i.test(ext) ? `${item.title || '资源'}${ext}` : item.title || '资源';
  try {
    const r = await api(`/api/instances/${inst.id}/import-url`, {
      method: 'POST', body: { url: dl.url, kind, filename },
    });
    toastOk('已导入实例', `${r.files || 0} 个文件${r.backup ? ' · 原存档已自动备份' : ''}`);
  } catch (e) { toastErr('下载失败', e.message); }
}

async function importDirect(inst, btn) {
  const url = directUrl.trim();
  if (!url) { toastErr('请输入直链', '例如 .zip / .litematic 文件地址'); return; }
  if (!inst) { toastErr('没有实例', '请先创建一个实例'); return; }
  btn.disabled = true;
  const old = btn.textContent;
  btn.textContent = '下载中…';
  const kind = /\.(litematic|schematic|schem)(?:[?#]|$)/i.test(url)
    ? 'schematic'
    : (mode === 'schematics' ? 'schematic' : 'map');
  try {
    const r = await api(`/api/instances/${inst.id}/import-url`, {
      method: 'POST', body: { url, kind },
    });
    toastOk('已导入实例', `${r.files || 0} 个文件${r.backup ? ' · 原存档已自动备份' : ''}`);
    directUrl = '';
    renderPage();
  } catch (e) { toastErr('下载失败', e.message); }
  finally { btn.disabled = false; btn.textContent = old; }
}

function instance() {
  return state.instances.find((i) => i.id === state.settings.lastInstanceId) || state.instances[0] || null;
}

function openExternal(url) {
  if (window.desktopWindow?.openExternal) window.desktopWindow.openExternal(url);
  else window.open(url, '_blank', 'noopener');
}

function siteCard(key) {
  const s = SITES[key];
  const q = query.trim();
  const url = q ? s.search + encodeURIComponent(q) : s.url;
  const fallback = h('span', { class: 'source-logo-fallback' }, s.name.slice(0, 1));
  const logo = s.logo
    ? h('img', {
      src: s.logo, alt: s.name, loading: 'lazy',
      onerror: (e) => { e.target.style.display = 'none'; e.target.nextSibling.style.display = 'grid'; },
    })
    : null;
  return h('div', { class: 'source-card' }, [
    h('div', { class: 'source-head' }, [
      h('div', {
        class: `source-logo ${s.logo ? 'has-img' : ''}`,
        style: s.logo ? {} : { color: s.color, borderColor: `color-mix(in srgb, ${s.color} 45%, transparent)` },
      }, s.logo ? [logo, fallback] : fallback),
      h('div', { class: 'grow' }, [
        h('div', { class: 'source-name' }, s.name),
        h('div', { class: 'source-url ellipsis' }, s.url.replace(/^https?:\/\//, '')),
      ]),
    ]),
    h('div', { class: 'row', style: { gap: '5px', flexWrap: 'wrap', margin: '8px 0' } }, s.tags.map((t) => badge(t))),
    h('div', { class: 'row', style: { gap: '6px' } }, [
      h('button', { class: 'btn btn-sm btn-primary', onclick: () => openExternal(url) }, q ? '搜索' : '打开网站'),
      h('button', { class: 'btn btn-sm', onclick: () => openExternal(s.url) }, '主页'),
    ]),
  ]);
}

function resultThumb(item) {
  const placeholder = () => h('div', { class: 'web-result-img placeholder' }, [
    h('span', {
      class: 'ph-icon',
      html: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="3" y="4.5" width="18" height="15" rx="2.5"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m4 17 4.8-4.8a1.5 1.5 0 0 1 2.1 0L20 20"/></svg>',
    }),
    h('span', { class: 'ph-text' }, '暂无图片'),
  ]);
  if (!item.image) return placeholder();
  return h('img', {
    class: 'web-result-img', src: item.image, alt: '', loading: 'lazy',
    onerror: (e) => { e.target.replaceWith(placeholder()); },
  });
}

function shadeColor(hex, factor) {
  try {
    const n = parseInt(String(hex).slice(1), 16);
    const r = Math.min(255, Math.max(0, Math.round(((n >> 16) & 255) * factor)));
    const g = Math.min(255, Math.max(0, Math.round(((n >> 8) & 255) * factor)));
    const b = Math.min(255, Math.max(0, Math.round((n & 255) * factor)));
    return `rgb(${r},${g},${b})`;
  } catch { return hex; }
}

async function openSchematicPreview(inst, item) {
  let viewer = null;
  const wrap = h('div', { class: 'schematic-preview-wrap' }, h('div', { class: 'hint' }, '正在解析投影…'));
  modal({
    title: `投影预览 · ${item.name}`, wide: true, body: wrap, actions: [{ label: '关闭', kind: 'primary' }],
    onClose: () => { try { viewer?.dispose?.(); } catch { /* ignore */ } viewer = null; },
  });
  try {
    const data = await api(`/api/instances/${encodeURIComponent(inst.id)}/schematics/preview?name=${encodeURIComponent(item.name)}`);
    const size = data.size || {};
    const blocks = data.blocks || [];
    if (!blocks.length) { wrap.replaceChildren(h('div', { class: 'hint' }, '这个投影里没有非空气方块，或格式暂不支持。')); return; }
    const top = new Map();
    for (let i = 0; i < blocks.length; i += 4) {
      const x = blocks[i], y = blocks[i + 1], z = blocks[i + 2], pi = blocks[i + 3];
      const key = x + ',' + z;
      const old = top.get(key);
      if (!old || y > old.y) top.set(key, { y, pi });
    }
    const cell = Math.max(2, Math.min(14, Math.floor(700 / Math.max(size.x || 1, size.z || 1))));
    const canvas = h('canvas', { class: 'schematic-canvas' });
    canvas.width = Math.max(1, size.x * cell);
    canvas.height = Math.max(1, size.z * cell);
    const g = canvas.getContext('2d');
    g.fillStyle = 'rgba(0,0,0,.12)';
    g.fillRect(0, 0, canvas.width, canvas.height);
    for (const [key, cellData] of top) {
      const [x, z] = key.split(',').map(Number);
      const color = (data.palette || [])[cellData.pi] || '#888';
      g.fillStyle = shadeColor(color, 0.82 + Math.min(0.36, (cellData.y / Math.max(1, size.y - 1)) * 0.36));
      g.fillRect(x * cell, z * cell, cell, cell);
    }
    const legend = h('div', { class: 'schematic-legend' }, (data.legend || []).map((it) => h('span', { class: 'schematic-legend-item' }, [
      h('i', { style: { background: it.color } }),
      `${it.name} × ${it.count}`,
    ])));
    const flatPane = h('div', { class: 'preview-pane' }, [
      h('div', { class: 'schematic-legend-wrap' }, legend),
      h('div', { class: 'schematic-map-scroll' }, canvas),
      h('div', { class: 'hint' }, '2D 俯视图：每个像素取该列最高的非空气方块，并按方块颜色与高度着色。'),
    ]);
    const canvas3d = h('canvas', { class: 'voxel-canvas', 'aria-label': '投影 3D 立体预览' });
    const stageMsg = h('div', { class: 'voxel-message', style: { display: 'none' } });
    const stage3d = h('div', { class: 'voxel-stage', style: { display: 'none' } }, [canvas3d, stageMsg]);
    const hint = h('div', { class: 'voxel-hint' }, '3D 立体预览：拖动旋转 · 滚轮缩放');
    const resetBtn = h('button', { class: 'btn btn-sm', type: 'button', style: { display: 'none' }, onclick: () => viewer?.resetView?.() }, '重置视角');
    const autoBtn = h('button', { class: 'btn btn-sm', type: 'button', style: { display: 'none' } }, '暂停旋转');
    let mode = '2d';
    const tab2d = h('button', { class: 'preview-tab active', type: 'button' }, '2D 俯视');
    const tab3d = h('button', { class: 'preview-tab', type: 'button' }, '3D 立体');
    const disposeViewer = () => {
      try { viewer?.dispose?.(); } catch { /* ignore */ }
      viewer = null;
    };
    const showMode = (next) => {
      mode = next;
      tab2d.classList.toggle('active', mode === '2d');
      tab3d.classList.toggle('active', mode === '3d');
      flatPane.style.display = mode === '2d' ? '' : 'none';
      stage3d.style.display = mode === '3d' ? '' : 'none';
      hint.style.display = mode === '3d' ? '' : 'none';
      resetBtn.style.display = mode === '3d' ? '' : 'none';
      autoBtn.style.display = mode === '3d' ? '' : 'none';
      disposeViewer();
      stageMsg.style.display = 'none';
      if (mode !== '3d') return;
      try {
        const mesh = buildSchematicMesh(data);
        if (!mesh) throw new Error('这个投影没有可显示的体素');
        viewer = createVoxelViewer(canvas3d, { mesh, autoRotate: true });
        autoBtn.textContent = '暂停旋转';
      } catch (err) {
        stageMsg.textContent = '3D 预览暂不可用：' + (err.message || 'WebGL 初始化失败');
        stageMsg.style.display = '';
      }
    };
    tab2d.addEventListener('click', () => showMode('2d'));
    tab3d.addEventListener('click', () => showMode('3d'));
    autoBtn.addEventListener('click', () => {
      if (!viewer) return;
      const next = !viewer.getAutoRotate();
      viewer.setAutoRotate(next);
      autoBtn.textContent = next ? '暂停旋转' : '自动旋转';
    });
    wrap.replaceChildren(
      h('div', { class: 'preview-head' }, [
        h('div', { class: 'row', style: { gap: '8px', flexWrap: 'wrap' } }, [
          badge('真实方块布局', 'accent'),
          h('span', { class: 'hint' }, `${data.format || item.format} · ${size.x}×${size.y}×${size.z} · ${data.blockCount} 个非空气方块`),
        ]),
        h('div', { class: 'preview-switch', role: 'tablist', 'aria-label': '投影预览模式' }, [tab2d, tab3d]),
      ]),
      h('div', { class: 'preview-actions' }, [resetBtn, autoBtn]),
      flatPane, stage3d, hint,
    );
    showMode('2d');
  } catch (err) { wrap.replaceChildren(h('div', { class: 'callout warn' }, '投影解析失败：' + err.message)); }
}

function localSchematicPanel() {
  const inst = instance();
  const list = h('div', { class: 'schematic-local-list' }, h('span', { class: 'hint' }, '正在读取本地投影…'));
  const panel = h('div', { class: 'panel schematic-local-panel', style: { padding: '14px' } }, [
    h('div', { class: 'panel-title' }, '本地投影预览'),
    h('div', { class: 'hint', style: { marginTop: '4px' } }, '读取当前实例 schematics 文件夹中的 .schematic / .litematic / .schem，显示真实方块布局俯视图。'),
    list,
  ]);
  if (!inst) { list.replaceChildren(h('span', { class: 'hint' }, '还没有实例。')); return panel; }
  api(`/api/instances/${encodeURIComponent(inst.id)}/schematics`).then((r) => {
    const items = r.items || [];
    if (!items.length) { list.replaceChildren(h('span', { class: 'hint' }, '这个实例里还没有本地投影文件。下载或导入后会出现在这里。')); return; }
    list.replaceChildren(...items.map((item) => h('div', { class: 'schematic-local-row' }, [
      h('div', { class: 'grow' }, [
        h('div', { class: 'ellipsis', style: { fontWeight: '600', fontSize: '12.5px' } }, item.name),
        h('div', { class: 'hint' }, `${item.format} · ${fmtBytes(item.size || 0)} · ${new Date(item.mtime).toLocaleString('zh-CN')}`),
      ]),
      h('button', { class: 'btn btn-sm btn-primary', onclick: () => openSchematicPreview(inst, item) }, '预览'),
    ])));
  }).catch((err) => list.replaceChildren(h('span', { class: 'hint' }, '无法读取本地投影：' + err.message)));
  return panel;
}

function renderPage() {
  if (!view) return;
  const sources = DIRECT_SOURCES[mode] || DIRECT_SOURCES.sources;
  if (mode !== lastMode) {
    lastMode = mode;
    directItems = [];
    directError = '';
    directPage = 1;
    directHasMore = false;
    directTotal = 0;
    pendingAuto = true;
    if (!sources.some(([key]) => key === directSource)) directSource = sources[0]?.[0] || 'mczw';
  }
  view.innerHTML = '';
  const cfg = MODES[mode] || MODES.sources;
  const inst = instance();
  function submitSearch() {
    query = search.value.trim();
    if (mode === 'maps' || mode === 'schematics') {
      directQuery = query;
      searchDirect();
    } else {
      renderPage();
    }
  }
  const search = h('input', {
    class: 'input grow',
    placeholder: mode === 'schematics' ? '搜索投影 / 蓝图，留空显示最新' : mode === 'maps' ? '搜索地图关键词，留空显示最新' : '搜索关键词，再点站点卡片',
    value: query,
    oninput: (e) => { query = e.target.value; },
    onkeydown: (e) => { if (e.key === 'Enter') submitSearch(); },
  });
  const instSelect = h('select', {
    class: 'select', style: { width: '260px' },
    onchange: (e) => { patchSettings({ lastInstanceId: e.target.value }).catch(() => {}); },
  }, state.instances.map((i) => h('option', { value: i.id, selected: i.id === inst?.id }, `${i.name}${i.versionId ? ' · ' + i.versionId : ''}`)));
  const folderBtn = cfg.folder ? h('button', {
    class: 'btn', disabled: !inst,
    onclick: async () => {
      if (!inst) return;
      try { await api(`/api/instances/${inst.id}/open`, { method: 'POST', body: { type: cfg.folder } }); }
      catch (e) { toastErr('打开失败', e.message); }
    },
  }, mode === 'schematics' ? '打开投影文件夹' : '打开存档文件夹') : null;
  let directBtn = null;
  const directInput = cfg.folder ? h('input', {
    class: 'input grow', placeholder: mode === 'schematics' ? '直链：.litematic / .schematic / .zip' : '直链：地图 .zip 下载地址',
    value: directUrl, oninput: (e) => { directUrl = e.target.value; },
  }) : null;
  if (cfg.folder) {
    directBtn = h('button', { class: 'btn btn-primary', onclick: () => importDirect(inst, directBtn) }, '下载到实例');
  }
  const localInput = cfg.folder ? h('input', {
    type: 'file', accept: mode === 'schematics' ? '.zip,.litematic,.schematic,.schem' : '.zip',
    style: { display: 'none' },
    onchange: (e) => { const f = e.target.files?.[0]; if (f) importLocalFile(f); e.target.value = ''; },
  }) : null;
  const localBtn = cfg.folder ? h('button', { class: 'btn', onclick: () => localInput.click() }, '导入本地文件') : null;

  const directSourceSelect = h('div', { class: 'source-pills', role: 'group', 'aria-label': '内容来源' },
    sources.map(([key, label]) => h('button', {
      type: 'button', class: `source-pill ${key === directSource ? 'active' : ''}`, 'data-key': key,
      onclick: (e) => {
        directSource = key;
        for (const b of e.currentTarget.parentElement.children) b.classList.toggle('active', b === e.currentTarget);
        directItems = [];
        directError = '';
        directPage = 1;
        directHasMore = false;
        if (mode === 'maps' || mode === 'schematics') { directQuery = query.trim(); searchDirect(); }
        else renderPage();
      },
    }, label)));
  const resultCards = directItems.map((item) => {
    const dl = (item.downloads || []).find((d) => d.direct);
    const meta = [item.author, item.date ? String(item.date).slice(0, 10) : '', ...(item.meta || [])].filter(Boolean).join(' · ');
    return h('div', { class: 'web-result' }, [
      resultThumb(item),
      h('div', { class: 'grow' }, [
        h('div', { class: 'web-result-title-row' }, [
          h('div', { class: 'web-result-title ellipsis' }, item.title),
          item.platform ? h('span', { class: `web-platform ${item.source || directSource}` }, item.platform) : null,
        ]),
        meta ? h('div', { class: 'web-result-meta ellipsis' }, meta) : null,
        item.excerpt ? h('div', { class: 'hint web-result-ex' }, item.excerpt) : null,
        h('div', { class: 'row web-result-actions' }, [
          h('button', { class: 'btn btn-sm', onclick: () => openExternal(item.url) }, '查看详情'),
          dl && cfg.folder
            ? h('button', { class: 'btn btn-sm btn-primary', onclick: () => downloadResult(item) }, dl.kind === 'schematic' ? '下载投影' : '下载地图')
            : (cfg.folder && item.downloadNote ? h('span', { class: 'web-download-note' }, item.downloadNote) : null),
        ]),
      ]),
    ]);
  });
  const resultsBlock = directLoading && !directItems.length
    ? h('div', { class: 'web-loading' }, [h('span', { class: 'news-spinner' }), h('span', {}, '正在加载内容…')])
    : resultCards.length
      ? h('div', { class: 'web-results' }, resultCards)
      : h('div', { class: 'hint', style: { marginTop: '8px' } },
        directLoading ? '正在加载…' : (directQuery.trim() ? '没有找到匹配内容，换个关键词试试。' : '还没有内容，点搜索刷新最新列表。'));
  const pager = directItems.length ? h('div', { class: 'web-pager' }, [
    h('span', { class: 'hint' }, `已加载 ${directItems.length} 条${directTotal ? ` · 共 ${directTotal} 条` : ''}`),
    directHasMore
      ? h('button', { class: 'btn btn-sm', disabled: directLoading, onclick: () => searchDirect(false) }, directLoading ? '正在加载…' : '下一页')
      : h('span', { class: 'hint' }, '没有更多了'),
  ]) : null;
  const sourceHint = directSource === 'pixelmap'
    ? '直接读取像素茶艺地图站的公开接口，可按关键词搜索地图与建筑投影。'
    : directSource === 'mcimg'
      ? '直接读取拾木空间的公开接口，搜到的 .litematic / .schematic 可直接放进实例。'
      : '读取站点公开的搜索结果；没有公开接口的站点仍可打开外链。';
  const directPanel = h('div', { class: 'panel', style: { padding: '14px' } }, [
    h('div', { class: 'panel-title' }, '搜索结果'),
    h('div', { class: 'hint', style: { marginTop: '4px' } }, sourceHint),
    h('div', { class: 'filter-bar', style: { marginTop: '10px' } }, [
      h('span', { class: 'small muted' }, '内容来源'), directSourceSelect,
    ]),
    cfg.folder ? h('div', { class: 'row', style: { marginTop: '8px', gap: '8px', flexWrap: 'wrap' } }, [
      h('span', { class: 'small muted' }, '目标实例'), instSelect, folderBtn,
    ]) : null,
    cfg.folder ? h('div', { class: 'row', style: { marginTop: '8px', gap: '8px', flexWrap: 'wrap' } }, [
      h('span', { class: 'small muted' }, '本地导入'), localBtn, localInput,
    ]) : null,
    directError ? h('div', { class: 'callout warn', style: { marginTop: '8px' } }, directError) : null,
    resultsBlock,
    pager,
  ]);

  view.append(h('div', { class: 'home' }, [
    h('div', { class: 'panel', style: { padding: '14px' } }, [
      h('div', { class: 'panel-title' }, cfg.title),
      h('div', { class: 'hint', style: { marginTop: '4px' } }, cfg.sub),
      h('div', { class: 'filter-bar', style: { marginTop: '12px' } }, [
        search,
        h('button', { class: 'btn btn-primary', disabled: directLoading, onclick: submitSearch }, directLoading ? '搜索中…' : (mode === 'maps' || mode === 'schematics' ? '搜索' : '应用搜索')),
      ]),
      cfg.folder ? h('div', { class: 'hint', style: { marginTop: '4px' } }, '搜索会直接查询站点内容接口；关键词留空时显示最新内容。') : null,
      cfg.folder ? h('div', { class: 'row', style: { marginTop: '10px', gap: '8px', flexWrap: 'wrap' } }, [
        directInput,
        directBtn,
      ]) : null,
      cfg.folder ? h('div', { class: 'hint', style: { marginTop: '4px' } }, '也可以直接粘贴第三方站点提供的直链，启动器会下载并解压到目标文件夹。') : null,
    ]),
    mode === 'schematics' ? localSchematicPanel() : null,
    mode === 'sources' ? null : directPanel,
    h('div', { class: 'callout warn disclaimer-callout' }, [
      h('strong', {}, '免责声明：'),
      h('span', {}, mode === 'maps' || mode === 'schematics'
        ? '地图、投影等资源均由第三方作者或资源站提供，并由其上传、发布至公开平台。Aplish 仅提供检索与下载入口，不代表本启动器制作、审核或存储这些内容，亦不对其来源、安全性、完整性、可用性及版权承担责任。下载和使用前请自行查毒、备份存档，并遵守原作者及对应站点的服务条款。'
        : '以下为第三方资源站。Aplish 不存储、不代理、不保证资源安全与版权合规；下载和使用前请自行查毒、备份存档，并遵守对应站点的服务条款。'),
    ]),
    mode === 'sources' ? h('div', { class: 'source-grid' }, cfg.sites.map(siteCard)) : null,
  ]));
}

export default {
  async render(el, ctx) {
    view = el; ctxRef = ctx;
    mode = ['maps', 'schematics', 'sources'].includes(ctx?.route) ? ctx.route : 'sources';
    renderPage();
    if (pendingAuto) {
      pendingAuto = false;
      if (mode === 'maps' || mode === 'schematics') {
        directQuery = '';
        searchDirect();
      }
    }
  },
  destroy() { view = null; ctxRef = null; },
};
