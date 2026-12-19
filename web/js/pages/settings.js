/* ================= 设置页 ================= */
import {
  h, toast, toastOk, toastErr, badge, switchEl, rangeRow, sectionTitle, kvList, promptDialog, confirmDialog, copyText, fmtBytes, modal,
} from '../ui.js';
import { state, api, patchSettings, applyAppearance, loadState, applyHiddenPages } from '../state.js';
import { icon } from '../icons.js';

let view = null;
let savedToastTimer = null;
let ctxRef = null;
let javas = [];
let javaLoading = false;
let media = [];
let wallpaperList = [];
let toolbox = null;

async function loadToolbox() {
  try {
    toolbox = await api('/api/toolbox/status');
    if (toolbox?.storagePending) {
      api('/api/toolbox/storage').then((r) => {
        if (!r?.disk) return;
        toolbox = { ...toolbox, disk: r.disk, storagePending: false };
        if (toolboxRefresh) toolboxRefresh();
      }).catch(() => {});
    }
  } catch { toolbox = null; }
}

export async function ensureToolboxData() {
  await loadToolbox();
}

const PRESETS = [
  { key: 'default', label: '默认色' },
  { key: 'autumn', label: '秋日斑驳森林' }, { key: 'coral', label: '珊瑚礁' },
  { key: 'village', label: '村庄' }, { key: 'end', label: '末地' },
  { key: 'stronghold', label: '要塞' }, { key: 'night', label: '夜晚平原' },
  { key: 'plains', label: '平原' }, { key: 'monument', label: '海底神殿' },
  { key: 'mottled', label: '斑驳森林' }, { key: 'end-outer', label: '末地外岛' },
  { key: 'desert', label: '沙漠' }, { key: 'cherry', label: '樱花树林' },
  { key: 'aurora', label: '极光' }, { key: 'sunset', label: '暮色' },
  { key: 'ocean', label: '深海' }, { key: 'forest', label: '森林' }, { key: 'void', label: '虚空' },
];

async function loadJava() {
  javaLoading = true;
  try {
    const r = await api('/api/java');
    javas = r.javas || r.java || (Array.isArray(r) ? r : []) || [];
  } catch {
    javas = [];
  }
  javaLoading = false;
}

async function loadMedia() {
  try {
    const [r, w] = await Promise.all([
      api('/api/media/list'),
      api('/api/media/wallpapers').catch(() => ({ items: [] })),
    ]);
    media = r.files || [];
    wallpaperList = w.items || [];
  } catch { media = []; wallpaperList = []; }
}

function settingRow(label, desc, control) {
  return h('div', { class: 'setting-row' }, [
    h('div', {}, [h('div', { class: 'sr-label' }, label), desc ? h('div', { class: 'sr-desc' }, desc) : null]),
    h('div', { class: 'sr-control' }, control),
  ]);
}

function card(title, children, hint = '', reset = null) {
  return h('div', { class: 'panel' }, [
    h('div', { class: 'panel-head' }, [
      h('div', { class: 'panel-title' }, title),
      reset ? h('button', { class: 'btn btn-sm btn-ghost', title: '还原本页设置', html: `${icon('undo', 13)}<span>还原</span>`, onclick: reset }) : null,
    ]),
    ...children,
    hint ? h('div', { class: 'hint', style: { marginTop: '10px' } }, hint) : null,
  ]);
}

const SECTION_DEFAULTS = {
  general: { windowWidth: 0, windowHeight: 0, showSnapshots: false, showOldVersions: false, translateModNames: true, autoUpdateManifest: true },
  appearance: {
    uiTheme: 'original', layoutStyle: 'original', glassFrost: 60, theme: 'light', accent: '#1962f5', navAccent: '#1962f5', navShape: 'circle',
    topbarColor: '#1962f5', topbarTintEnabled: false,
    surfaceTintEnabled: false, surfaceTint: '#ffd6e7', surfaceText: '#1b2430',
    showMascot: true, mascotSound: true,
    background: { type: 'preset', value: 'aurora', blur: 0, dim: 0.35, opacity: 1 },
    clockStyle: { font: 'thin', scale: 1, color: '#ffffff', bg: 'none', bgOpacity: 0.34, showDate: true },
  },
  java: { javaPath: 'auto', memoryMb: 4096, autoMemory: true, jvmArgs: '' },
  download: { downloadSource: 'auto', maxConcurrentDownloads: 24, downloadThreads: 12, maxUploadMb: 4096 },
  account: { microsoftClientId: 'c36a9fb6-4f2a-41ff-90bd-ae7cc92031eb', translationEnabled: true },
  update: { updateFeedUrl: 'https://raw.githubusercontent.com/Applefish20/Aplish/main/update.json', autoCheckUpdate: true },
};

async function resetSection(key) {
  try {
    const defaults = { ...SECTION_DEFAULTS[key] };
    await save(defaults, true);
    ctxRef.refresh();
    toastOk('已还原', '本页设置已恢复默认值');
  } catch (e) { toastErr('还原失败', e.message); }
}

async function save(patch, silent = true) {
  try {
    await patchSettings(patch);
    applyHiddenPages();
    if (!silent) {
      // 颜色选择器 oninput 会连续触发；不要在每次移动时堆一串“设置已保存”。
      clearTimeout(savedToastTimer);
      savedToastTimer = setTimeout(() => toastOk('设置已保存'), 500);
    }
  } catch (e) { toastErr('保存失败', e.message); }
}

async function setHiddenPage(key, on) {
  const set = new Set(Array.isArray(state.settings.hiddenPages) ? state.settings.hiddenPages : []);
  if (on) set.add(key); else set.delete(key);
  await save({ hiddenPages: [...set] });
}

async function setHiddenTab(key, on) {
  const set = new Set(Array.isArray(state.settings.hiddenTabs) ? state.settings.hiddenTabs : []);
  if (on) set.add(key); else set.delete(key);
  await save({ hiddenTabs: [...set] });
}

function hideCompactGroup() {
  return h('div', { class: 'settings-group compact' }, [
    h('div', { class: 'settings-group-head', style: { alignItems: 'flex-start' } }, [
      h('div', {}, [
        h('div', { class: 'settings-group-title' }, '隐藏与精简'),
        h('div', { class: 'hint' }, '不想看的页面、下载栏目和菜单文字，点一下直接关掉。'),
      ]),
      h('label', { class: 'row', style: { gap: '7px', flex: '0 0 auto', alignItems: 'center', cursor: 'pointer' } }, [
        h('span', { class: 'small' }, '隐藏菜单文字'),
        switchEl(state.settings.hideNavText === true, (v) => save({ hideNavText: v })),
      ]),
    ]),
    settingRow('显示美西螈', '左下角的小挂件；关闭后不占位置、不播放音效。', switchEl(state.settings.showMascot !== false, (v) => save({ showMascot: v }, false))),
    settingRow('美西螈音效', '点击时播放随机啾啾声；关闭后完全静音。', switchEl(state.settings.mascotSound !== false, (v) => save({ mascotSound: v }, false))),
    h('div', { class: 'hide-grid compact' }, [
      ...[['downloads', '下载'], ['accounts', '账户'], ['skins', '皮肤'], ['logs', '日志'], ['servers', '服务器'], ['terracotta', '联机'], ['hosts', '开服'], ['toolbox', '百宝箱'], ['migrate', '迁移']]
        .map(([key, label]) => h('div', { class: `hide-chip ${(state.settings.hiddenPages || []).includes(key) ? 'on' : ''}` }, [
          h('span', {}, label), switchEl((state.settings.hiddenPages || []).includes(key), (v) => setHiddenPage(key, v)),
        ])),
      ...[['maps', '地图'], ['schematics', '投影'], ['sources', '资源站']]
        .map(([key, label]) => h('div', { class: `hide-chip ${(state.settings.hiddenTabs || []).includes(key) ? 'on' : ''}` }, [
          h('span', {}, label), switchEl((state.settings.hiddenTabs || []).includes(key), (v) => setHiddenTab(key, v)),
        ])),
    ]),
    settingRow('首页统计', '启动页四张统计卡片。', switchEl(state.settings.showStats !== false, (v) => save({ showStats: v }, false))),
    settingRow('首页版本卡片', '启动页下方的实例列表。', switchEl(state.settings.showInstances !== false, (v) => save({ showInstances: v }, false))),
    settingRow('首页 MC 新闻', '右侧新闻栏。', switchEl(state.settings.showNews !== false, (v) => save({ showNews: v }, false))),
    settingRow('快照版本', '下载页显示快照分类。', switchEl(state.settings.showSnapshots === true, (v) => save({ showSnapshots: v }, false))),
  ]);
}

function openColorSettings() {
  const s = state.settings;
  const colorRow = (label, hint, key, fallback) => {
    const input = h('input', {
      type: 'color', class: 'input', style: { width: '64px', padding: '3px', height: '36px' }, value: s[key] || fallback,
      oninput: (e) => save(key === 'topbarColor'
        ? { topbarColor: e.target.value, topbarTintEnabled: true, surfaceTint: e.target.value, surfaceTintEnabled: true, surfaceText: state.settings.theme === 'dark' ? '#ffffff' : '#1b2430' }
        : { [key]: e.target.value }, false),
    });
    const reset = h('button', { class: 'btn btn-sm', type: 'button', onclick: () => { input.value = fallback; save({ [key]: fallback }, false); } }, '还原');
    return h('div', { class: 'row', style: { justifyContent: 'space-between', gap: '12px', padding: '9px 0', borderBottom: '1px solid var(--line)' } }, [
      h('div', {}, [h('div', { style: { fontWeight: '650' } }, label), h('div', { class: 'hint' }, hint)]),
      h('div', { class: 'row', style: { gap: '7px', flex: '0 0 auto' } }, [reset, input]),
    ]);
  };
  const toggle = (label, hint, key) => h('label', { class: 'row', style: { justifyContent: 'space-between', gap: '12px', padding: '9px 0', borderBottom: '1px solid var(--line)' } }, [
    h('div', {}, [h('div', { style: { fontWeight: '650' } }, label), h('div', { class: 'hint' }, hint)]),
    switchEl(state.settings[key] === true, (v) => save({ [key]: v }, false)),
  ]);
  modal({
    title: '颜色设置',
    wide: true,
    body: h('div', { class: 'col', style: { gap: '2px' } }, [
      h('div', { class: 'hint', style: { marginBottom: '4px' } }, '所有颜色集中在这里。点「还原」只恢复当前这一项。'),
      colorRow('强调色', '按钮、高亮和进度条的主色。', 'accent', '#1962f5'),
      colorRow('顶栏颜色', '顶部整条栏目的底色。', 'topbarColor', '#1962f5'),
      toggle('显示顶栏颜色', '关闭后顶栏恢复透明。', 'topbarTintEnabled'),
      colorRow('菜单按钮颜色', '左侧菜单激活项和图标颜色。', 'navAccent', '#1962f5'),
      toggle('只给菜单栏染色', '只改左侧菜单栏，不动内容卡片和背景。', 'surfaceTintEnabled'),
      colorRow('菜单底色', '左侧菜单栏的底色。', 'surfaceTint', '#ffd6e7'),
      colorRow('菜单文字', '左侧菜单和栏目标题的文字颜色。', 'surfaceText', '#ffffff'),
      h('div', { class: 'hint', style: { marginTop: '10px' } }, '提示：颜色对比度太低时，文字可能看不清，建议浅底配深字或深底配浅字。'),
    ]),
    actions: [{ label: '关闭', kind: 'primary' }],
  });
}

function appearanceCard() {
  const s = state.settings;
  const bg = s.background || {};
  let frostTimer = null;
  const patchBg = (patch) => save({ background: { ...(state.settings.background || {}), ...patch } });
  const uiThemeRow = h('div', { class: 'row', style: { gap: '8px' } }, [
    h('button', {
      class: `btn btn-sm ${s.uiTheme !== 'glass' ? 'btn-primary' : ''}`,
      onclick: async () => { await save({ uiTheme: 'original' }, false); ctxRef.refresh(); },
    }, '原始'),
    h('button', {
      class: `btn btn-sm ${s.uiTheme === 'glass' ? 'btn-primary' : ''}`,
      onclick: async () => { await save({ uiTheme: 'glass' }, false); ctxRef.refresh(); },
    }, '玻璃 Glass'),
  ]);
  const layoutRow = h('div', { class: 'row', style: { gap: '8px' } }, [
    h('button', {
      class: `btn btn-sm ${s.layoutStyle !== 'new' ? 'btn-primary' : ''}`,
      onclick: async () => { await save({ layoutStyle: 'original' }, false); ctxRef.refresh(); },
    }, '原始'),
    h('button', {
      class: `btn btn-sm ${s.layoutStyle === 'new' ? 'btn-primary' : ''}`,
      onclick: async () => { await save({ layoutStyle: 'new' }, false); ctxRef.refresh(); },
    }, '简洁'),
  ]);
  const themeRow = h('div', { class: 'row', style: { gap: '8px' } }, [
    h('button', {
      class: `btn btn-sm ${s.theme !== 'light' ? 'btn-primary' : ''}`,
      onclick: async () => { await save({ theme: 'dark' }, false); ctxRef.refresh(); },
    }, '深色'),
    h('button', {
      class: `btn btn-sm ${s.theme === 'light' ? 'btn-primary' : ''}`,
      onclick: async () => { await save({ theme: 'light' }, false); ctxRef.refresh(); },
    }, '浅色'),
  ]);
  const presets = [['#1962f5', '蓝'], ['#ff6fae', '粉'], ['#19b89a', '薄荷'], ['#f0a22e', '金'], ['#8b5cf6', '紫'], ['#ef4444', '红']];
  const presetRow = h('div', { class: 'row', style: { gap: '7px', flexWrap: 'wrap' } }, presets.map(([color, label]) => h('button', {
    type: 'button', class: 'color-swatch', title: label,
    style: { background: color },
    onclick: () => save({ accent: color, navAccent: color, topbarColor: color, topbarTintEnabled: true, surfaceTint: color, surfaceTintEnabled: true, surfaceText: state.settings.theme === 'dark' ? '#ffffff' : '#1b2430' }, false),
  }, '')));
  const navShapeRow = h('div', { class: 'row', style: { gap: '8px' } }, [
    h('button', { class: `btn btn-sm ${s.navShape === 'square' ? 'btn-primary' : ''}`, onclick: () => save({ navShape: 'square' }, false) }, '方形'),
    h('button', { class: `btn btn-sm ${s.navShape !== 'square' ? 'btn-primary' : ''}`, onclick: () => save({ navShape: 'circle' }, false) }, '圆形'),
  ]);
  const webInput = h('input', {
    class: 'input grow', placeholder: 'https://example.com/wallpaper.html',
    value: bg.type === 'web' ? (bg.value || '') : '',
  });
  const applyWebBg = async () => {
    const url = webInput.value.trim();
    if (!/^https?:\/\//i.test(url)) { toastErr('网页地址不正确', '请填写 http:// 或 https:// 开头的地址'); return; }
    await save({ background: { ...(state.settings.background || {}), type: 'web', value: url } });
    ctxRef.refresh();
  };
  webInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') applyWebBg(); });
  const solidColor = h('input', {
    type: 'color', class: 'input', style: { width: '64px', padding: '3px', height: '36px' },
    value: bg.type === 'solid' ? (bg.color || '#7cc7ff') : '#7cc7ff',
  });
  const applySolidBg = async (color = solidColor.value) => {
    await save({ background: { ...(state.settings.background || {}), type: 'solid', color } });
    ctxRef.refresh();
  };
  const solidPresets = [
    ['#7cc7ff', '蓝'], ['#ffe08a', '黄'], ['#9ee6b8', '绿'], ['#ffb3c1', '粉'], ['#c7b8ff', '紫'], ['#ff9f80', '橙'],
  ];
  const solidRow = h('div', { class: 'row', style: { gap: '7px', flexWrap: 'wrap' } }, [
    solidColor,
    ...solidPresets.map(([color, label]) => h('button', {
      type: 'button', class: 'color-swatch', title: label, style: { background: color },
      onclick: () => { solidColor.value = color; applySolidBg(color); },
    }, '')),
    h('button', { class: 'btn btn-sm btn-primary', onclick: () => applySolidBg() }, '应用纯色'),
  ]);
  const thumbs = h('div', { class: 'bg-picker' });
  for (const p of PRESETS) {
    thumbs.append(h('div', {
      class: `bg-thumb bg-preset-${p.key} ${bg.type === 'preset' && (bg.value || 'aurora') === p.key ? 'selected' : ''}`,
      onclick: async () => {
        await save({ background: { type: 'preset', value: p.key } });
        ctxRef.refresh();
      },
    }, h('span', {}, p.label)));
  }
  const wallpaperNames = (s.wallpaperNames && typeof s.wallpaperNames === 'object') ? s.wallpaperNames : {};
  const nameFor = (url, fallback) => String(wallpaperNames[url] || fallback || '').trim() || fallback || '未命名壁纸';
  const renameWallpaper = async (url, fallback) => {
    const current = nameFor(url, fallback);
    const name = await promptDialog({ title: '重命名壁纸', label: '壁纸名称', value: current, placeholder: fallback });
    if (name === null) return;
    const clean = String(name || '').trim().slice(0, 40) || fallback;
    await save({ wallpaperNames: { ...wallpaperNames, [url]: clean } }, false);
    toastOk('壁纸已重命名', clean);
    ctxRef.refresh();
  };
  const removeWallpaperName = async (url) => {
    if (!(url in wallpaperNames)) return;
    const next = { ...wallpaperNames }; delete next[url];
    await save({ wallpaperNames: next }, false);
  };
  const mediaThumbs = media.slice(0, 18).map((m) => {
    const fallback = String(m.name || '').replace(/\.[^.]+$/i, '') || '我的壁纸';
    const label = nameFor(m.url, fallback);
    const isVideo = /\.(mp4|webm)$/i.test(m.name || '');
    const selected = (bg.type === (isVideo ? 'video' : 'image')) && bg.value === m.url;
    const tile = h('div', {
      class: `bg-thumb media-thumb ${isVideo ? 'bg-video-thumb' : ''} ${selected ? 'selected' : ''}`,
      style: isVideo ? {} : { backgroundImage: `url("${m.url}")` },
      'aria-label': label,
      onclick: async () => { await save({ background: { ...(state.settings.background || {}), type: isVideo ? 'video' : 'image', value: m.url } }); ctxRef.refresh(); },
    }, [
      isVideo ? h('video', {
        class: 'bg-thumb-media', src: m.url, muted: true, loop: true, playsinline: true, preload: 'metadata',
        onloadedmetadata: (e) => {
          try { e.currentTarget.currentTime = Math.min(1.2, Math.max(0.1, (e.currentTarget.duration || 2) / 3)); } catch { /* ignore */ }
        },
      }) : null,
      h('span', { class: 'bg-thumb-name' }, label),
      h('span', { class: 'bg-thumb-kind' }, isVideo ? '视频' : '图片'),
      h('div', { class: 'bg-thumb-actions' }, [
        h('button', {
          class: 'bg-thumb-rename', type: 'button', 'aria-label': `重命名 ${label}`, title: '重命名',
          onclick: async (e) => { e.preventDefault(); e.stopPropagation(); await renameWallpaper(m.url, fallback); },
        }, '✎'),
        h('button', {
          class: 'bg-thumb-del', type: 'button', 'aria-label': `删除 ${label}`, title: '删除',
          onclick: async (e) => {
            e.preventDefault(); e.stopPropagation();
            if (!await confirmDialog({ title: '删除壁纸', message: `确定删除「${label}」吗？删除后本地文件也会移除。`, okText: '删除', danger: true })) return;
            try {
              await api('/api/media/delete', { method: 'POST', body: { url: m.url } });
              const current = state.settings.background || {};
              if (current.value === m.url) await save({ background: { type: 'none', value: '' } }, true);
              await removeWallpaperName(m.url);
              await loadMedia();
              ctxRef.refresh();
              toastOk('壁纸已删除', label);
            } catch (err) { toastErr('删除壁纸失败', err.message); }
          },
        }, '×'),
      ]),
    ]);
    if (isVideo) {
      tile.addEventListener('mouseenter', () => { const v = tile.querySelector('video'); if (v) { v.muted = true; v.play().catch(() => {}); } });
      tile.addEventListener('mouseleave', () => { const v = tile.querySelector('video'); if (v) v.pause(); });
    }
    return tile;
  });
  const livelyThumbs = wallpaperList.map((w) => {
    const fallback = w.name || '动态壁纸';
    const label = nameFor(w.url, fallback);
    return h('div', {
      class: `bg-thumb media-thumb lively-thumb ${bg.type === 'lively' && bg.value === w.url ? 'selected' : ''}`,
      'aria-label': label,
      style: w.preview ? {} : { background: 'linear-gradient(135deg, rgba(84,120,200,.8), rgba(28,36,58,.95))' },
      onclick: async () => { await save({ background: { ...(state.settings.background || {}), type: 'lively', value: w.url } }); ctxRef.refresh(); },
    }, [
      w.preview ? h('img', { class: 'bg-thumb-media', src: w.preview, alt: label, loading: 'lazy' }) : h('span', { class: 'bg-thumb-fallback' }, '</>'),
      h('span', { class: 'bg-thumb-name' }, label),
      h('span', { class: 'bg-thumb-kind lively' }, '动态壁纸'),
      h('div', { class: 'bg-thumb-actions' }, [
        h('button', {
          class: 'bg-thumb-rename', type: 'button', 'aria-label': `重命名 ${label}`, title: '重命名',
          onclick: async (e) => { e.preventDefault(); e.stopPropagation(); await renameWallpaper(w.url, fallback); },
        }, '✎'),
        h('button', {
          class: 'bg-thumb-del', type: 'button', 'aria-label': `删除 ${label}`, title: '删除',
          onclick: async (e) => {
            e.preventDefault(); e.stopPropagation();
            if (!await confirmDialog({ title: '删除动态壁纸', message: `确定删除「${label}」吗？删除后本地解压的文件也会移除。`, okText: '删除', danger: true })) return;
            try {
              await api('/api/media/delete', { method: 'POST', body: { url: w.url } });
              const current = state.settings.background || {};
              if (current.value === w.url) await save({ background: { type: 'none', value: '' } }, true);
              await removeWallpaperName(w.url);
              await loadMedia();
              ctxRef.refresh();
              toastOk('动态壁纸已删除', label);
            } catch (err) { toastErr('删除动态壁纸失败', err.message); }
          },
        }, '×'),
      ]),
    ]);
  });
  const myWallpaperItems = [...mediaThumbs, ...livelyThumbs];
  const myWallpapersBlock = h('div', {}, [
    h('div', { class: 'label', style: { marginTop: '14px', marginBottom: '8px' } }, '我的壁纸'),
    h('div', { class: 'hint', style: { marginBottom: '8px' } }, '图片、视频和 Lively 网页动态壁纸统一管理：悬停查看动态预览，点 ✎ 可自由改名，点 × 删除。'),
    myWallpaperItems.length ? h('div', { class: 'bg-picker media-picker' }, myWallpaperItems) : h('div', { class: 'hint' }, '还没有上传壁纸。上传图片/视频，或导入 Lively .zip 动态壁纸后会出现在这里。'),
  ]);
  const customBgPresets = Array.isArray(s.customBgPresets) ? s.customBgPresets : [];
  const savePresets = async (list) => { await save({ customBgPresets: list }, false); ctxRef.refresh(); };
  const customPresetThumbs = customBgPresets.length
    ? h('div', { class: 'bg-picker custom-bg-picker' }, customBgPresets.map((p) => h('div', {
      class: `bg-thumb ${(bg.type === p.type && bg.value === p.url) ? 'selected' : ''}`,
      style: p.type === 'video' ? {} : { backgroundImage: `url("${p.url}")` },
      'aria-label': p.name || '自定义预设',
      onclick: async () => { await save({ background: { type: p.type, value: p.url } }); ctxRef.refresh(); },
    }, [
      h('span', { class: 'bg-thumb-name' }, p.type === 'video' ? '▶ ' + (p.name || '视频') : (p.name || '预设')),
      h('div', { class: 'bg-thumb-actions' }, [
        h('button', {
          class: 'bg-thumb-rename', type: 'button', 'aria-label': '重命名这个预设', title: '重命名',
          onclick: async (e) => {
            e.preventDefault(); e.stopPropagation();
            const name = await promptDialog({ title: '重命名背景预设', label: '预设名称', value: p.name || '', placeholder: '我的背景' });
            if (name === null) return;
            const clean = String(name || '').trim().slice(0, 40) || '我的背景';
            await savePresets(customBgPresets.map((x) => x.id === p.id ? { ...x, name: clean } : x));
            toastOk('预设已重命名', clean);
          },
        }, '✎'),
        h('button', {
          class: 'bg-thumb-del', type: 'button', 'aria-label': '删除这个预设',
          onclick: async (e) => {
            e.preventDefault(); e.stopPropagation();
            if (!await confirmDialog({ title: '删除预设', message: `删除预设「${p.name || '未命名'}」？不会删除原始背景文件。`, okText: '删除', danger: true })) return;
            await savePresets(customBgPresets.filter((x) => x.id !== p.id));
            toastOk('预设已删除');
          },
        }, '×'),
      ]),
    ])))
    : h('div', { class: 'hint' }, '还没有自定义预设。先设置一个背景，再点「把当前背景存为预设」。');
  const addPresetBtn = h('button', {
    class: 'btn btn-sm', type: 'button',
    onclick: async () => {
      if (!['image', 'video', 'web'].includes(bg.type) || !bg.value) { toastErr('没有可保存的背景', '先上传或选择一个背景'); return; }
      const defaultName = `我的背景 ${customBgPresets.length + 1}`;
      const name = await promptDialog({ title: '保存背景预设', label: '预设名称', placeholder: defaultName, value: defaultName });
      if (name === null) return;
      const next = [...customBgPresets, { id: 'bgp-' + Date.now(), name: String(name || defaultName).trim() || defaultName, url: bg.value, type: bg.type }];
      await savePresets(next);
      toastOk('已保存为背景预设', name || defaultName);
    },
  }, '把当前背景存为预设');

  const currentBgUrl = (bg.type === 'image' || bg.type === 'video' || bg.type === 'lively') ? String(bg.value || '') : '';
  const removeBgBtn = currentBgUrl ? h('button', {
    class: 'btn btn-sm btn-danger', type: 'button',
    onclick: async () => {
      if (!await confirmDialog({
        title: '删除当前背景',
        message: currentBgUrl.startsWith('/media/') ? '确定删除当前上传的背景文件吗？删除后本地文件也会移除。' : '确定移除当前背景吗？',
        okText: '删除', danger: true,
      })) return;
      try {
        if (currentBgUrl.startsWith('/media/')) await api('/api/media/delete', { method: 'POST', body: { url: currentBgUrl } });
        await save({ background: { type: 'none', value: '' } }, true);
        await loadMedia();
        ctxRef.refresh();
        toastOk('背景已删除');
      } catch (err) { toastErr('删除背景失败', err.message); }
    },
  }, '删除当前背景') : null;
  const uploadBtn = h('button', { class: 'btn btn-sm', onclick: () => uploadInput.click() }, '上传图片/视频');
  const uploadInput = h('input', { type: 'file', accept: 'image/*,video/mp4,video/webm', style: { display: 'none' }, onchange: (e) => uploadBg(e.target.files[0]) });
  const livelyInput = h('input', { type: 'file', accept: '.zip,application/zip', style: { display: 'none' }, onchange: (e) => { const f = e.target.files?.[0]; e.target.value = ''; uploadLively(f); } });
  const livelyBtn = h('button', { class: 'btn btn-sm', type: 'button', onclick: () => livelyInput.click() }, '导入 Lively 动态壁纸 (.zip)');
  const uploadLively = async (file) => {
    if (!file) return;
    if (file.size > 120 * 1024 * 1024) { toastErr('压缩包太大', '最大支持 120 MB'); return; }
    try {
      const fd = new FormData();
      fd.append('file', file, file.name || 'wallpaper.zip');
      const r = await api('/api/media/wallpaper/upload', { method: 'POST', body: fd });
      await loadMedia();
      await save({ background: { ...(state.settings.background || {}), type: 'lively', value: r.item.url } }, false);
      toastOk('动态壁纸已导入并应用', r.item?.name || file.name);
      ctxRef.refresh();
    } catch (err) { toastErr('导入动态壁纸失败', err.message); }
  };
  const urlBtn = h('button', { class: 'btn btn-sm', onclick: async () => {
    const url = await promptDialog({ title: '网络图片', label: '图片 URL（支持 http/https）', placeholder: 'https://example.com/bg.jpg' });
    if (url) { await save({ background: { type: 'image', value: url } }); ctxRef.refresh(); }
  } }, '网络图片');
  const clearBtn = h('button', { class: 'btn btn-sm', onclick: async () => { await save({ background: { type: 'none', value: '' } }); ctxRef.refresh(); } }, '默认背景');
  const hasVideoBg = (bg.type === 'video' || bg.type === 'lively') && bg.value;
  const dropZone = h('div', {
    class: `bg-dropzone ${hasVideoBg ? 'has-video-bg' : ''}`,
    dataset: { dropKind: 'background' },
    style: bg.type === 'image' && bg.value ? { backgroundImage: `url("${bg.value}")` } : {},
    onclick: () => uploadInput.click(),
    ondragover: (e) => { e.preventDefault(); e.stopPropagation(); e.currentTarget.classList.add('drag'); },
    ondragleave: (e) => { e.stopPropagation(); e.currentTarget.classList.remove('drag'); },
    ondrop: (e) => {
      e.preventDefault(); e.stopPropagation();
      e.currentTarget.classList.remove('drag');
      uploadBg(e.dataTransfer?.files?.[0]);
    },
  }, [
    h('div', { class: 'bg-drop-text' }, hasVideoBg ? '当前使用动态壁纸，点击或拖入图片/视频替换' : (bg.type === 'image' && bg.value ? '点击或拖入图片/视频替换背景' : '点击或拖入图片/视频作为背景')),
    h('div', { class: 'bg-drop-sub' }, 'PNG / JPG / WebP / MP4 / WebM，自动保存到本地 media 目录，最大 300 MB；Lively HTML 动态壁纸请用下方 .zip 导入'),
  ]);
  const livelyField = h('div', { class: 'field', style: { marginTop: '10px' } }, [
    h('label', {}, 'Lively 网页动态壁纸（.zip）'),
    h('div', { class: 'row', style: { gap: '7px', flexWrap: 'wrap' } }, [
      livelyBtn, livelyInput,
      h('span', { class: 'hint' }, '支持 Lively Wallpaper 的 HTML 网页壁纸，无需先解压；导入后自动出现在「我的壁纸」，可改名、看预览、随时切换。'),
    ]),
    h('div', { class: 'hint' }, '网页在沙箱 iframe 中运行，不接触启动器数据；音频律动等 Lively 专属宿主能力可能受限，但纯视觉动画可正常运行。'),
  ]);

  const fontInput = h('input', {
    type: 'file', accept: '.ttf,.otf,.woff,.woff2,font/ttf,font/otf,font/woff,font/woff2',
    style: { display: 'none' },
    onchange: async (e) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      if (file.size > 35 * 1024 * 1024) { toastErr('字体太大', '最大支持 35 MB'); return; }
      try {
        const fd = new FormData();
        fd.append('file', file, file.name || 'font.ttf');
        const r = await api('/api/fonts/upload', { method: 'POST', body: fd, headers: { 'x-filename': encodeURIComponent(file.name || 'font.ttf') } });
        await save({ customFontUrl: r.url, customFontName: r.name || file.name }, false);
        toastOk('字体已应用', file.name);
        ctxRef.refresh();
      } catch (err) { toastErr('字体上传失败', err.message); }
    },
  });
  const fontRow = h('div', { class: 'row font-row', style: { gap: '8px', flexWrap: 'wrap' } }, [
    h('button', { class: 'btn btn-sm', type: 'button', onclick: () => fontInput.click() }, '上传字体'),
    s.customFontUrl ? h('span', { class: 'hint' }, `当前：${s.customFontName || '自定义字体'}`) : h('span', { class: 'hint' }, '支持 TTF / OTF / WOFF / WOFF2，最大 35 MB'),
    s.customFontUrl ? h('button', {
      class: 'btn btn-sm', type: 'button',
      onclick: async () => { await save({ customFontUrl: '', customFontName: '' }, false); toastOk('已恢复默认字体'); ctxRef.refresh(); },
    }, '恢复默认字体') : null,
    h('div', { class: 'font-preview' }, 'Aplish 字体预览 · 中文 0123456789'),
    fontInput,
  ]);
  const fontList = h('div', { class: 'font-preset-list' }, h('span', { class: 'hint' }, '正在读取已上传字体…'));
  api('/api/fonts/list').then((r) => {
    const files = r.files || [];
    if (!files.length) { fontList.replaceChildren(h('span', { class: 'hint' }, '还没有上传过字体。')); return; }
    fontList.replaceChildren(...files.map((f) => h('div', { class: `font-preset ${s.customFontUrl === f.url ? 'on' : ''}` }, [
      h('button', {
        class: 'font-preset-apply', type: 'button', 'aria-label': `应用字体 ${f.name}`,
        onclick: async () => { await save({ customFontUrl: f.url, customFontName: f.name }, false); toastOk('字体已应用', f.name); ctxRef.refresh(); },
      }, f.name),
      h('button', {
        class: 'font-preset-del', type: 'button', 'aria-label': `删除字体 ${f.name}`,
        onclick: async () => {
          if (!await confirmDialog({ title: '删除已上传字体', message: `删除字体「${f.name}」？删除后需要重新上传。`, okText: '删除', danger: true })) return;
          try {
            await api('/api/fonts/delete', { method: 'POST', body: { url: f.url } });
            if (s.customFontUrl === f.url) await save({ customFontUrl: '', customFontName: '' }, false);
            toastOk('字体已删除', f.name);
            ctxRef.refresh();
          } catch (err) { toastErr('删除字体失败', err.message); }
        },
      }, '×'),
    ])));
  }).catch(() => fontList.replaceChildren(h('span', { class: 'hint' }, '字体列表读取失败，请检查网络。')));

  return card('主题与背景', [
    h('div', { class: 'settings-group-title' }, '界面颜色'),
    settingRow('界面主题', '原始保留当前界面；玻璃 Glass 使用半透明液态玻璃材质和共享高亮动效，建议搭配壁纸或动态壁纸。', uiThemeRow),
    settingRow('界面样式', '简洁：底部菜单、左上时间、右侧新闻、右下版本与开始游戏，适合搭配壁纸；原始保留传统侧边栏布局。', layoutRow),
    settingRow('自定义字体', '上传字体文件后保存在本机，可以随时切换或删除；预览文字更清楚。', h('div', { class: 'col font-setting-control', style: { gap: '7px' } }, [fontRow, fontList])),
    settingRow('一键配色', '同时设置主色、菜单按钮和顶栏颜色；点了会自动打开顶栏颜色。', presetRow),
    settingRow('颜色设置', '顶栏、菜单、文字和按钮颜色集中在一个面板里，逐项可还原。', h('button', { class: 'btn btn-sm', type: 'button', onclick: openColorSettings }, '打开颜色设置')),
    settingRow('明暗模式', '深色 / 浅色；玻璃主题也同时支持两种模式。', themeRow),
    settingRow('隐藏文字时的按钮形状', '隐藏菜单文字后，图标按钮可以保持方形或变成圆形。', navShapeRow),
    h('div', { class: 'settings-group-title', style: { marginTop: '12px' } }, '背景'),
    h('div', { style: { marginTop: '6px' } }, [
      h('div', { class: 'label', style: { marginBottom: '8px' } }, '背景预设'),
      h('div', { class: 'hint', style: { marginBottom: '8px' } }, '点击任意缩略图立即应用；这里只改启动器整体背景，不会改版本卡片封面。'),
      thumbs,
      myWallpapersBlock,
      h('div', { class: 'label', style: { marginTop: '14px', marginBottom: '8px' } }, '我的背景预设'),
      customPresetThumbs,
      h('div', { class: 'row', style: { marginTop: '8px', gap: '7px', flexWrap: 'wrap' } }, [addPresetBtn]),
      h('div', { class: 'field', style: { marginTop: '12px' } }, [
        h('label', {}, '网页动态壁纸（实验性）'),
        h('div', { class: 'row', style: { gap: '7px', flexWrap: 'wrap' } }, [
          webInput,
          h('button', { class: 'btn btn-sm btn-primary', onclick: applyWebBg }, '应用网页'),
          h('button', { class: 'btn btn-sm', onclick: () => { webInput.value = ''; save({ background: { ...(state.settings.background || {}), type: 'none', value: '' } }); ctxRef.refresh(); } }, '停用'),
        ]),
        h('div', { class: 'hint' }, '支持 http/https 网页作为背景；网页需要允许被 iframe 嵌入，否则会显示空白。动态壁纸的脚本在沙箱内运行，不接触启动器数据。'),
      ]),
      h('div', { class: 'field', style: { marginTop: '10px' } }, [
        h('label', {}, '纯色背景'),
        solidRow,
        h('div', { class: 'hint' }, '选蓝、黄、绿等纯色；不会上传图片，也不占额外空间。'),
      ]),
      h('div', { class: 'row', style: { marginTop: '10px', gap: '8px' } }, [uploadBtn, urlBtn, clearBtn, removeBgBtn, uploadInput]),
      dropZone,
      livelyField,
    ]),
    h('div', { style: { marginTop: '10px' } }, [
      settingRow('背景模糊', '对任意背景生效（像素）。', rangeRow({
        min: 0, max: 30, step: 1, value: bg.blur || 0,
        onChange: (v) => patchBg({ blur: v }),
        format: (v) => v + ' px',
      })),
      settingRow('背景变暗', '提高文字可读性。', rangeRow({
        min: 0, max: 0.9, step: 0.05, value: bg.dim ?? 0.35,
        onChange: (v) => patchBg({ dim: v }),
        format: (v) => Math.round(v * 100) + '%',
      })),
      s.uiTheme === 'glass' ? settingRow('玻璃磨砂', '只在玻璃主题显示。数值越高越朦胧；建议搭配壁纸或动态壁纸。', rangeRow({
        min: 0, max: 100, step: 1, value: s.glassFrost ?? 60,
        onChange: (v) => {
          state.settings.glassFrost = v;
          applyAppearance();
          clearTimeout(frostTimer);
          frostTimer = setTimeout(() => save({ glassFrost: v }, false), 180);
        },
        format: (v) => v + '%',
      })) : null,
    ]),
    hideCompactGroup(),
  ], '背景图片会保存在启动器数据目录的 media 文件夹中。', () => resetSection('appearance'));
}

function javaCard() {
  const s = state.settings;
  const javaSelect = h('select', {
    class: 'select',
    onchange: (e) => {
      const v = e.target.value;
      javaPathInput.value = v === 'auto' ? '' : v;
      javaPathInput.disabled = v === 'auto';
      save({ javaPath: v === 'auto' ? 'auto' : v });
    },
  }, [
    h('option', { value: 'auto', selected: !s.javaPath || s.javaPath === 'auto' }, '自动选择（推荐）'),
    ...javas.map((j) => h('option', { value: j.path, selected: j.path === s.javaPath }, `Java ${j.major} · ${j.vendor || ''} · ${j.path}`)),
    h('option', { value: 'custom', selected: s.javaPath && s.javaPath !== 'auto' && !javas.some((j) => j.path === s.javaPath) }, '自定义路径…'),
  ]);
  const javaPathInput = h('input', {
    class: 'input', placeholder: 'java.exe 的完整路径', value: s.javaPath && s.javaPath !== 'auto' ? s.javaPath : '',
    disabled: !s.javaPath || s.javaPath === 'auto',
    onchange: (e) => save({ javaPath: e.target.value.trim() || 'auto' }),
  });
  const memValue = s.memoryMb || 4096;
  const memRange = rangeRow({
    min: 1024, max: 16384, step: 512, value: memValue,
    onChange: async (v) => { document.getElementById('mem-value').textContent = v + ' MB'; },
    format: () => '',
  });
  const memLabel = h('span', { id: 'mem-value', class: 'badge accent' }, memValue + ' MB');
  const saveMemBtn = h('button', { class: 'btn btn-sm', onclick: () => {
    const val = Number(memRange.querySelector('input').value);
    save({ memoryMb: val }, false);
  } }, '应用');

  return card('Java 运行时与内存', [
    h('div', { class: 'field', style: { marginBottom: '10px' } }, [
      h('div', { class: 'row', style: { justifyContent: 'space-between' } }, [
        h('label', { class: 'label' }, javaLoading && !javas.length ? '正在扫描 Java…' : `已检测到 ${javas.length} 个 Java`),
        h('button', {
          class: 'btn btn-sm btn-ghost', onclick: async () => { await loadJava(); ctxRef.refresh(); },
        }, javaLoading ? '检测中…' : '重新检测'),
      ]),
      javaSelect,
      javaPathInput,
    ]),
    settingRow('最大内存', '建议 4-8 GB；模组整合包可适当增加。', h('div', { class: 'row' }, [memLabel, saveMemBtn])),
    h('div', { style: { padding: '0 0 6px' } }, memRange),
    settingRow('自动分配内存', '按物理内存的一半计算，上限 8 GB。', switchEl(s.autoMemory, (v) => save({ autoMemory: v }))),
    settingRow('下载并发数', '同时下载多少个文件；网络较差时调低。', h('select', {
      class: 'select', style: { width: '100px' },
      onchange: (e) => save({ maxConcurrentDownloads: Number(e.target.value) }),
    }, [2, 4, 6, 8, 12, 16, 24, 32].map((n) => h('option', { value: n, selected: n === (s.maxConcurrentDownloads || 24) }, String(n))))),
    settingRow('下载线程数', '大文件（>4MB）使用多连接分段下载，1 为关闭。', h('select', {
      class: 'select', style: { width: '100px' },
      onchange: (e) => save({ downloadThreads: Number(e.target.value) }),
    }, [1, 2, 4, 6, 8, 12, 16].map((n) => h('option', { value: n, selected: n === (s.downloadThreads || 12) }, n === 1 ? '1（关闭）' : String(n))))),
    h('div', { class: 'field', style: { marginTop: '8px' } }, [
      h('label', {}, '全局 JVM 参数'),
      h('textarea', {
        class: 'textarea', rows: 2, placeholder: '例如 -XX:+UseZGC -Dfile.encoding=UTF-8',
        onchange: (e) => save({ jvmArgs: e.target.value }),
      }, s.jvmArgs || ''),
    ]),
  ], '每个实例可在实例设置中单独覆盖 Java 路径、内存与 JVM 参数。', () => resetSection('java'));
}

async function uploadBg(file) {
  if (!file) return;
  const isVideo = String(file.type || '').startsWith('video/') || /\.(mp4|webm)$/i.test(file.name || '');
  const isImage = String(file.type || '').startsWith('image/');
  if (!isVideo && !isImage) { toastErr('格式不支持', '请选择 PNG / JPG / WebP 图片，或 MP4 / WebM 视频'); return; }
  if (file.size > 300 * 1024 * 1024) { toastErr('文件太大', '背景文件不能超过 300 MB'); return; }
  try {
    const fd = new FormData();
    fd.append('file', file, file.name || (isVideo ? 'background.mp4' : 'background.png'));
    const r = await api('/api/media/upload', { method: 'POST', body: fd });
    const originalName = String(file.name || '').replace(/\.[^.]+$/i, '').trim().slice(0, 40) || (isVideo ? '我的视频壁纸' : '我的图片壁纸');
    const nextNames = { ...(state.settings.wallpaperNames || {}) };
    if (!nextNames[r.url]) nextNames[r.url] = originalName;
    await save({ background: { ...(state.settings.background || {}), type: isVideo ? 'video' : 'image', value: r.url }, wallpaperNames: nextNames });
    applyAppearance();
    toastOk(isVideo ? '动态壁纸已更新' : '背景已更新', file.name);
    ctxRef.refresh();
  } catch (e) { toastErr('上传失败', e.message); }
}

function downloadCard() {
  const s = state.settings;
  return card('下载设置', [
    settingRow('下载源', '官方源更稳定；镜像源在国内网络可能更快。', h('select', {
      class: 'select', style: { width: '150px' },
      onchange: (e) => save({ downloadSource: e.target.value }, false),
    }, [
      h('option', { value: 'auto', selected: s.downloadSource === 'auto' }, '自动（推荐）'),
      h('option', { value: 'mirror', selected: s.downloadSource === 'mirror' }, '国内镜像（BMCLAPI）'),
      h('option', { value: 'official', selected: s.downloadSource === 'official' }, 'Mojang 官方'),
    ])),
    settingRow('整合包上传上限', '本地导入 .mrpack / .zip 的大小上限，单位 MB。修改后立即生效。', h('div', { class: 'row', style: { gap: '6px' } }, [
      h('input', {
        class: 'input', type: 'number', min: 64, max: 16384, step: 64,
        style: { width: '110px' }, value: s.maxUploadMb || 4096,
        onchange: (e) => {
          const v = Math.max(64, Math.min(16384, Number(e.target.value) || 4096));
          e.target.value = v;
          save({ maxUploadMb: v }, false);
        },
      }),
      h('span', { class: 'muted small' }, 'MB'),
      h('span', { class: 'hint' }, '默认 4096 MB（4 GB）'),
    ])),
    h('div', { class: 'field', style: { marginTop: '8px' } }, [
      h('label', {}, 'CurseForge API Key（可选）'),
      h('input', {
        class: 'input', type: 'password', placeholder: '用于下载 CurseForge 整合包', value: s.curseforgeApiKey || '',
        onchange: (e) => save({ curseforgeApiKey: e.target.value.trim() }),
      }),
      h('div', { class: 'hint' }, 'CurseForge 官方下载需要 API Key；不填时只能安装 Modrinth 整合包与本地整合包中可直链的文件。'),
    ]),
  ], '下载的游戏文件会全局缓存在数据目录 launcher/shared 下，供所有实例共享。', () => resetSection('download'));
}

function accountCard() {
  const s = state.settings;
  return card('登录配置', [
    h('div', { class: 'field' }, [
      h('label', {}, '微软 OAuth Client ID'),
      h('input', {
        class: 'input mono', value: s.microsoftClientId || '',
        onchange: (e) => save({ microsoftClientId: e.target.value.trim() }),
      }),
      h('div', { class: 'hint' }, '默认使用开源启动器公共客户端 ID，支持设备码登录。如遇微软限制可填入自己的 Azure 应用 ID。'),
    ]),
    h('div', { class: 'field', style: { marginTop: '10px' } }, [
      h('label', {}, '模组汉化'),
      h('div', { class: 'row', style: { justifyContent: 'space-between' } }, [
        h('span', { class: 'hint' }, '启动前检查并安装简体中文汉化资源包'),
        switchEl(s.translationEnabled !== false, (v) => save({ translationEnabled: v })),
      ]),
    ]),
    h('div', { class: 'hint', style: { marginTop: '8px' } }, '账户令牌仅存储在本机 state.json 中，不会上传到任何服务器。'),
  ], '', () => resetSection('account'));
}

let toolboxRefresh = null;
export function setToolboxRefresh(fn) { toolboxRefresh = typeof fn === 'function' ? fn : null; }
function refreshToolbox() {
  if (toolboxRefresh) toolboxRefresh();
  else if (ctxRef) ctxRef.refresh();
}

export function toolboxCard() {
  const mem = toolbox?.memory || { rssMb: 0, heapUsedMb: 0, heapTotalMb: 0 };
  const disk = toolbox?.disk || {};
  const heapPct = mem.heapTotalMb ? Math.min(1, mem.heapUsedMb / mem.heapTotalMb) : 0;
  const mkResult = (text = '', cls = '') => h('div', { class: `tool-result ${cls}` }, text);

  const optimizeResult = mkResult(`当前进程占用约 ${mem.rssMb} MB，堆 ${mem.heapUsedMb}/${mem.heapTotalMb} MB。`);
  const optimizeBtn = h('button', { class: 'btn btn-primary btn-sm', onclick: async (e) => {
    const btn = e.currentTarget;
    try {
      btn.disabled = true; btn.textContent = '优化中…';
      const r = await api('/api/toolbox/optimize', { method: 'POST', body: {} });
      optimizeResult.className = 'tool-result ok';
      optimizeResult.textContent = `已触发垃圾回收：RSS ${r.before.rssMb} → ${r.after.rssMb} MB，释放约 ${r.freedMb} MB。`;
      await loadToolbox();
      toastOk('内存优化完成', `释放约 ${r.freedMb} MB`);
      refreshToolbox();
    } catch (err) { optimizeResult.className = 'tool-result err'; optimizeResult.textContent = '优化失败：' + err.message; }
    finally { btn.disabled = false; btn.textContent = '立即优化'; }
  } }, '立即优化');

  const targets = { cache: true, logs: true, temp: true, installers: false, modpacks: false };
  const cleanResult = mkResult(`可清理：缓存 ${fmtBytes(disk.cache || 0)} · 日志 ${fmtBytes(disk.logs || 0)} · 下载缓存 ${fmtBytes(disk.downloads || 0)}。`);
  const cleanBtn = h('button', { class: 'btn btn-sm', onclick: async (e) => {
    const btn = e.currentTarget;
    try {
      btn.disabled = true; btn.textContent = '清理中…';
      const r = await api('/api/toolbox/clean', { method: 'POST', body: { targets: Object.entries(targets).filter(([, v]) => v).map(([k]) => k) } });
      cleanResult.className = 'tool-result ok';
      cleanResult.textContent = `清理完成，释放 ${r.freedText}。`;
      await loadToolbox();
      toastOk('清理完成', r.freedText);
      refreshToolbox();
    } catch (err) { cleanResult.className = 'tool-result err'; cleanResult.textContent = '清理失败：' + err.message; }
    finally { btn.disabled = false; btn.textContent = '开始清理'; }
  } }, '开始清理');
  const cleanChecks = h('div', { class: 'row', style: { flexWrap: 'wrap', gap: '10px' } },
    [['cache', '缓存'], ['logs', '日志'], ['temp', '临时文件'], ['installers', '安装器'], ['modpacks', '整合包缓存']].map(([k, label]) =>
      h('label', { class: 'check' }, [h('input', {
        type: 'checkbox', checked: targets[k],
        onchange: (e) => { targets[k] = e.target.checked; },
      }), label])));

  const instSelect = h('select', { class: 'select', style: { width: '100%' } }, state.instances.length
    ? state.instances.map((i) => h('option', { value: i.id, selected: i.id === state.settings.lastInstanceId }, i.name))
    : [h('option', { value: '' }, '（暂无实例）')]);
  const verifyResult = mkResult('按 SHA1 重新校验版本文件，缺失或损坏的会自动重新下载。');
  const verifyBtn = h('button', { class: 'btn btn-sm', onclick: async (e) => {
    if (!instSelect.value) { toastErr('没有实例', ''); return; }
    const btn = e.currentTarget;
    try {
      btn.disabled = true; btn.textContent = '校验中…';
      const r = await api('/api/toolbox/verify', { method: 'POST', body: { instanceId: instSelect.value } });
      verifyResult.className = 'tool-result';
      verifyResult.textContent = `已开始校验 ${r.versionId}，进度见左下角任务栏，完成后会弹出结果。`;
    } catch (err) { verifyResult.className = 'tool-result err'; verifyResult.textContent = '校验失败：' + err.message; }
    finally { btn.disabled = false; btn.textContent = '校验并修复'; }
  } }, '校验并修复');

  const networkResult = h('div', { class: 'tool-result' }, '测试 Mojang / Modrinth / GitHub / Gitee / BMCLAPI 的连通性与延迟。');
  const networkBtn = h('button', { class: 'btn btn-sm', onclick: async (e) => {
    const btn = e.currentTarget;
    try {
      btn.disabled = true; btn.textContent = '测试中…';
      const r = await api('/api/toolbox/network');
      networkResult.className = 'tool-result';
      networkResult.innerHTML = '';
      networkResult.append(...r.results.map((x) => h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: '8px' } }, [
        h('span', {}, x.name),
        h('span', { style: { color: x.ok ? 'var(--ok)' : 'var(--err)' } }, x.ok ? `${x.ms} ms` : (x.error || '失败')),
      ])));
    } catch (err) { networkResult.className = 'tool-result err'; networkResult.textContent = '测试失败：' + err.message; }
    finally { btn.disabled = false; btn.textContent = '开始测试'; }
  } }, '开始测试');

  const portResult = h('div', { class: 'tool-result' }, '检查常用端口是否被占用（25555 / 25565 等）。');
  const portBtn = h('button', { class: 'btn btn-sm', onclick: async (e) => {
    const btn = e.currentTarget;
    try {
      btn.disabled = true; btn.textContent = '检测中…';
      const r = await api('/api/toolbox/ports');
      portResult.className = 'tool-result';
      portResult.innerHTML = '';
      portResult.append(...r.ports.map((p) => h('div', { style: { display: 'flex', justifyContent: 'space-between' } }, [
        h('span', { class: 'mono' }, ':' + p.port),
        h('span', { style: { color: p.free ? 'var(--ok)' : 'var(--warn)' } }, p.free ? '空闲' : '已占用'),
      ])));
    } catch (err) { portResult.className = 'tool-result err'; portResult.textContent = '检测失败：' + err.message; }
    finally { btn.disabled = false; btn.textContent = '检测端口'; }
  } }, '检测端口');

  const exportResult = mkResult('把设置、实例、日志和系统信息导出为 txt，方便排查问题。');
  const exportBtn = h('button', { class: 'btn btn-sm', onclick: async (e) => {
    const btn = e.currentTarget;
    try {
      btn.disabled = true; btn.textContent = '导出中…';
      const r = await api('/api/toolbox/export-logs', { method: 'POST', body: {} });
      exportResult.className = 'tool-result ok';
      exportResult.textContent = '已导出：' + r.path;
    } catch (err) { exportResult.className = 'tool-result err'; exportResult.textContent = '导出失败：' + err.message; }
    finally { btn.disabled = false; btn.textContent = '导出诊断'; }
  } }, '导出诊断');

  const resetResult = mkResult('恢复默认设置（不会删除实例、账户和存档）。');
  const resetBtn = h('button', { class: 'btn btn-sm btn-danger', onclick: async () => {
    const ok = await confirmDialog({ title: '重置设置', message: '确定恢复所有设置为默认值吗？实例、账户与存档不会受影响。', okText: '重置', danger: true });
    if (!ok) return;
    try {
      await api('/api/toolbox/reset-settings', { method: 'POST', body: {} });
      await loadState();
      toastOk('已恢复默认设置');
      refreshToolbox();
    } catch (err) { toastErr('重置失败', err.message); }
  } }, '恢复默认');

  const dlUrl = h('input', { class: 'input', placeholder: 'https://example.com/mod.jar' });
  const dlName = h('input', { class: 'input', placeholder: '保存文件名（留空自动识别）' });
  const dlInst = h('select', { class: 'select' }, state.instances.map((i) => h('option', { value: i.id, selected: i.id === state.settings.lastInstanceId }, i.name)));
  const dlTarget = h('select', { class: 'select' }, [
    h('option', { value: 'downloads' }, '下载目录'),
    h('option', { value: 'mods' }, '实例 mods'),
    h('option', { value: 'resourcepacks' }, '实例材质包'),
    h('option', { value: 'shaderpacks' }, '实例光影包'),
  ]);
  const dlResult = mkResult('支持任意直链文件，大文件自动使用多线程分段下载。');
  const dlBtn = h('button', { class: 'btn btn-sm btn-primary', onclick: async (e) => {
    const btn = e.currentTarget;
    try {
      btn.disabled = true; btn.textContent = '开始下载…';
      const r = await api('/api/toolbox/download', {
        method: 'POST',
        body: { url: dlUrl.value.trim(), filename: dlName.value.trim(), target: dlTarget.value, instanceId: dlInst.value },
      });
      dlResult.className = 'tool-result ok';
      dlResult.textContent = '已开始下载，进度见左下角任务栏\n保存到：' + r.path;
      dlUrl.value = '';
      dlName.value = '';
    } catch (err) { dlResult.className = 'tool-result err'; dlResult.textContent = '下载失败：' + err.message; }
    finally { btn.disabled = false; btn.textContent = '开始下载'; }
  } }, '开始下载');
  const customDownload = h('div', { class: 'col', style: { gap: '8px' } }, [
    dlUrl, dlName,
    h('div', { class: 'row', style: { gap: '8px' } }, [dlTarget, dlInst]),
    dlBtn,
  ]);

  const tool = (title, desc, controls, result) => h('div', { class: 'tool-item' }, [
    h('div', { class: 'tool-head' }, [h('div', { class: 'tool-title' }, title)]),
    h('div', { class: 'tool-desc' }, desc),
    controls,
    result,
  ]);

  return card('工具列表', [
    h('div', { class: 'tool-grid' }, [
      tool('内存优化', '清理启动器缓存并触发垃圾回收，降低后台内存占用。', h('div', { class: 'col', style: { gap: '8px' } }, [
        h('div', { class: 'gauge' }, h('i', { style: { width: Math.round(heapPct * 100) + '%' } })),
        optimizeBtn,
      ]), optimizeResult),
      tool('清理缓存', '删除临时文件、日志和下载缓存，不会删除已安装的游戏文件。', h('div', { class: 'col', style: { gap: '8px' } }, [cleanChecks, cleanBtn]), cleanResult),
      tool('游戏文件校验', '重新校验客户端、依赖库与资源文件，损坏的会自动重下。', h('div', { class: 'col', style: { gap: '8px' } }, [instSelect, verifyBtn]), verifyResult),
      tool('网络诊断', '检测各下载源与 API 的连通性，帮助判断下载慢的原因。', networkBtn, networkResult),
      tool('端口检测', '检查启动器端口与 Minecraft 默认端口是否被其他程序占用。', portBtn, portResult),
      tool('诊断导出', '生成一份包含日志与系统信息的诊断文件。', exportBtn, exportResult),
      tool('重置设置', '把所有设置恢复为默认值，保留账户、实例与存档。', resetBtn, resetResult),
      tool('自定义下载', '输入直链地址，下载到下载目录或实例的 mods / 材质 / 光影目录。', customDownload, dlResult),
    ]),
  ], '百宝箱中的操作都在本机完成，不会上传任何数据。');
}

function aboutCard() {
  return card('关于与数据', [
    kvList([
      ['数据目录', state.root],
      ['启动器版本', 'Aplish 4.1.2'],
      ['游戏启动', `${state.stats.launches || 0} 次 · ${Math.round((state.stats.playTimeMs || 0) / 60000)} 分钟`],
    ]),
    h('div', { class: 'row', style: { marginTop: '12px', gap: '8px', flexWrap: 'wrap' } }, [
      h('button', { class: 'btn btn-sm', onclick: () => copyText(state.root) }, '复制数据目录'),
      h('button', { class: 'btn btn-sm', onclick: () => showLogs() }, '查看启动器日志'),
      h('button', { class: 'btn btn-sm', onclick: () => showSystem() }, '系统信息'),
    ]),
    h('div', { class: 'hint', style: { marginTop: '10px' } },
      'Aplish 使用 Mojang 官方版本清单、Modrinth 开放 API 与 Fabric / Quilt / Forge 官方安装源。本程序仅供学习与个人使用，请支持正版 Minecraft。'),
    h('div', { class: 'legal-block', style: { marginTop: '16px' } }, [
      h('div', { class: 'panel-title', style: { marginBottom: '8px' } }, '法律信息'),
      h('div', { class: 'hint', style: { lineHeight: '1.8' } }, [
        h('div', {}, 'Copyright © 2026 Applefish · Aplish Launcher'),
        h('div', {}, 'Aplish 是非官方 Minecraft Java 版启动器，与 Mojang Studios、Microsoft 没有隶属或授权关系。'),
        h('div', {}, 'Minecraft 是 Mojang Studios 的商标；游戏本体、材质与商标版权归其各自权利人所有。'),
        h('div', {}, '本程序不包含 Minecraft 游戏本体，游戏文件由用户自行选择下载。'),
      ]),
      h('div', { class: 'row', style: { marginTop: '10px', gap: '8px', flexWrap: 'wrap' } }, [
        h('button', { class: 'btn btn-sm', onclick: () => { activeTab = 'credits'; ctxRef.refresh(); } }, '查看第三方许可'),
        h('a', {
          class: 'btn btn-sm', href: 'https://www.minecraft.net/zh-hans/terms', target: '_blank', rel: 'noreferrer',
        }, 'Minecraft 使用条款'),
        h('a', {
          class: 'btn btn-sm', href: 'https://www.electronjs.org/', target: '_blank', rel: 'noreferrer',
        }, 'Electron'),
      ]),
    ]),
  ]);
}

async function showLogs() {
  try {
    const r = await api('/api/logs');
    const lines = (r.lines || []).map((l) => `[${new Date(l.ts).toLocaleTimeString()}] ${l.level}: ${l.message}`);
    const { modal } = await import('../ui.js');
    modal({ title: '启动器日志', wide: true, body: h('pre', { class: 'console-body', style: { height: '360px' } }, lines.join('\n') || '暂无日志'), actions: [{ label: '关闭', kind: 'primary' }] });
  } catch (e) { toastErr('读取失败', e.message); }
}

async function showSystem() {
  try {
    const r = await api('/api/system');
    const { modal } = await import('../ui.js');
    modal({
      title: '系统信息', body: kvList([
        ['平台', `${r.platform} / ${r.arch}`],
        ['CPU 核心', String(r.cpus)],
        ['内存', `${r.totalMemMb} MB（可用 ${r.freeMemMb} MB）`],
        ['Node.js', r.node],
        ['主机名', r.hostname],
        ['数据目录', r.root],
        ['运行中的游戏', String(r.running?.length || 0)],
      ]), actions: [{ label: '关闭', kind: 'primary' }],
    });
  } catch (e) { toastErr('读取失败', e.message); }
}

const TABS = [
  { key: 'general', label: '通用', icon: 'settings' },
  { key: 'appearance', label: '个性化', icon: 'landscape' },
  { key: 'java', label: 'Java 与内存', icon: 'code' },
  { key: 'download', label: '下载与网络', icon: 'download' },
  { key: 'account', label: '账户与登录', icon: 'account' },
  { key: 'guide', label: '使用说明', icon: 'book' },
  { key: 'feedback', label: '反馈', icon: 'mail' },
  { key: 'update', label: '更新', icon: 'refresh' },
  { key: 'credits', label: '感谢', icon: 'heart' },
  { key: 'about', label: '免责声明', icon: 'shield' },
];
const SPONSOR_URL = 'https://afdian.com/a/applefishsun?utm_source=copylink&utm_medium=link';
const LANGUAGES = [
  { code: 'zh-CN', label: '简体中文', flag: '/assets/flags/cn.webp', enabled: true },
  { code: 'en-US', label: 'English (US)', flag: '/assets/flags/us.webp', enabled: false, note: '暂未提供' },
];
let activeTab = 'general';

function languagePicker() {
  const current = LANGUAGES[0];
  const button = h('button', { class: 'lang-button', type: 'button' }, [
    h('img', { class: 'lang-flag', src: current.flag, alt: '' }),
    h('span', {}, current.label),
    h('span', { class: 'lang-chev', html: icon('chevron', 13) }),
  ]);
  button.addEventListener('click', () => {
    const picker = modal({
      title: '界面语言',
      body: h('div', { class: 'lang-list' }, LANGUAGES.map((lang) => h('button', {
        class: `lang-option ${lang.enabled ? '' : 'disabled'}`,
        disabled: !lang.enabled,
        onclick: () => {
          if (!lang.enabled) return;
          picker.close?.();
          toast({ kind: 'info', title: '语言已是最新', message: '目前只有简体中文，English 还在路上。' });
        },
      }, [
        h('img', { class: 'lang-flag', src: lang.flag, alt: '' }),
        h('div', { class: 'grow' }, [
          h('div', { class: 'lang-name' }, lang.label),
          h('div', { class: 'lang-note' }, lang.note || (lang.enabled ? '当前语言' : '')),
        ]),
        lang.enabled ? badge('使用中', 'ok') : badge('Coming soon', 'violet'),
      ]))),
      actions: [{ label: '关闭', kind: 'primary' }],
    });
  });
  return button;
}

function generalCard() {
  const s = state.settings;
  return card('基础设置', [
    settingRow('界面语言', '目前提供简体中文；English (US) 已预留，暂未开放。', languagePicker()),
    settingRow('游戏窗口大小', '留空则使用游戏默认 1280×720；填写后启动时传入 --width / --height。', h('div', { class: 'row', style: { gap: '6px' } }, [
      h('input', {
        class: 'input', type: 'number', min: 320, max: 7680, placeholder: '宽 1280',
        style: { width: '105px' }, value: s.windowWidth || '',
        onchange: (e) => save({ windowWidth: Number(e.target.value) || 0 }),
      }),
      h('span', { class: 'muted' }, '×'),
      h('input', {
        class: 'input', type: 'number', min: 240, max: 4320, placeholder: '高 720',
        style: { width: '105px' }, value: s.windowHeight || '',
        onchange: (e) => save({ windowHeight: Number(e.target.value) || 0 }),
      }),
    ])),
    settingRow('显示远古版本', '显示 Beta 与 Alpha 分类。', switchEl(s.showOldVersions, (v) => save({ showOldVersions: v }))),
    settingRow('模组名称汉化', '在模组/整合包列表优先显示常用模组的中文名。', switchEl(s.translateModNames !== false, (v) => save({ translateModNames: v }))),
    settingRow('启动时刷新版本清单', '每 30 分钟自动更新一次。', switchEl(s.autoUpdateManifest !== false, (v) => save({ autoUpdateManifest: v }))),
    settingRow('下载缓存', '已安装的游戏文件会全局共享，不会重复下载。', h('span', { class: 'muted small' }, 'launcher/shared')),
    settingRow('数据目录', '实例、账户、存档与日志都在这里。', h('div', { class: 'row' }, [
      h('span', { class: 'mono small', style: { maxWidth: '260px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, state.root || '—'),
      h('button', { class: 'btn btn-sm', onclick: () => copyText(state.root || '') }, '复制'),
    ])),
  ], '改完立即生效并自动保存，不用重启，也不用拍打机箱。', () => resetSection('general'));
}

function creditsCard() {
  const items = [
    {
      name: 'Applefish', desc: 'Aplish 作者 · 负责写代码、修 bug，以及偶尔假装一切都在计划之中。', url: '',
      logo: '/assets/credits/applefish-avatar.png', fit: 'cover',
    },
    {
      name: '感谢我的粉丝们', desc: '谢谢每一个下载、测试、反馈和催更的人。没有你们，Aplish 大概还停在新建文件夹。', url: '',
      letter: '♥', cls: 'fans',
    },
    {
      name: 'Mojang Studios', desc: 'Minecraft 游戏本体和官方 API；没有它，我们只能启动一个空文件夹。', url: 'https://www.minecraft.net/',
      logo: '/assets/credits/mojang.png', fit: 'contain',
    },
    {
      name: 'Modrinth', desc: '模组、整合包、材质与光影的搜索下载主力，API 也还算说人话。', url: 'https://modrinth.com/',
      logo: '/assets/credits/modrinth.png', fit: 'contain',
    },
    {
      name: 'FabricMC / QuiltMC', desc: '轻量加载器，让老电脑也能体面地跑起来。', url: 'https://fabricmc.net/',
      logo: '/assets/credits/fabric.png', fit: 'contain',
    },
    {
      name: 'MinecraftForge / NeoForged', desc: '模组生态老大哥，启动慢一点，但东西是真的多。', url: 'https://minecraftforge.net/',
      logo: '/assets/credits/forge.png', fit: 'contain',
    },
    {
      name: 'MC百科', desc: '中文模组资料救星。看不懂英文描述时，来这里就对了。', url: 'https://www.mcmod.cn/',
      logo: '/assets/credits/mcmod.png', fit: 'contain',
    },
    {
      name: '红河 MC', desc: '感谢提供图标与资源支持，让启动器看起来不像 2008 年的作业。', url: 'https://honghemc.cn/app/index.html',
      logo: '/assets/credits/honghe.png', fit: 'contain',
    },
    {
      name: '拾木空间 MCIMG', desc: '投影、蓝图与建筑分享社区；启动器里的投影搜索就来自这里。', url: 'https://www.mcimg.com/',
      logo: '/assets/credits/mcimg.png', fit: 'contain',
    },
    {
      name: '像素茶艺地图站', desc: '地图与建筑作品站；启动器里的地图搜索由它提供内容。', url: 'https://goto.pixelmap.cc/maps',
      logo: '/assets/credits/pixelmap.png', fit: 'contain',
    },
    {
      name: 'authlib-injector', desc: '第三方皮肤站登录支持，终于不用顶着一张默认脸。', url: 'https://authlib-injector.yushi.moe/',
      logo: '/assets/credits/authlib.png', fit: 'contain',
    },
    {
      name: 'Terracotta 陶瓦联机', desc: '没公网 IP 也能联机，魔法程度大概相当于红石电路。', url: 'https://github.com/burningtnt/Terracotta',
      logo: '/assets/credits/terracotta.png', fit: 'contain',
    },
    {
      name: 'CFPA 汉化组', desc: '汉化组，让模组不再用英文考验你的四级。', url: 'https://github.com/CFPAOrg/Minecraft-Mod-Language-Package',
      logo: '/assets/credits/cfpa.png', fit: 'contain',
    },
    {
      name: 'PaperMC / PurpurMC', desc: '高性能服务端核心，开服玩家的老朋友。', url: 'https://papermc.io/',
      logo: '/assets/credits/paper.png', fit: 'contain',
    },
    {
      name: 'HMCL / PCL2', desc: '参考了 HMCL 与 Plain Craft Launcher 的交互和视觉；如果看起来顺手，那是站在他们肩膀上。', url: '',
      logos: ['/assets/credits/hmcl.png', '/assets/credits/pcl.png'],
    },
    {
      name: 'Electron / Node.js', desc: '让我们用网页技术写桌面软件，并为此付出一点内存代价。', url: 'https://www.electronjs.org/',
      logo: '/assets/credits/electron.png', fit: 'contain',
    },
  ];
  return card('开源项目与致谢', [
    h('div', { class: 'sponsor-banner' }, [
      h('div', {}, [
        h('div', { class: 'sponsor-title' }, '如果 Aplish 帮你省下了找模组的时间'),
        h('div', { class: 'sponsor-sub' }, '赞助一点，让作者少接两个广告，多写两行代码。'),
      ]),
      h('a', {
        class: 'btn btn-primary', href: SPONSOR_URL, target: '_blank', rel: 'noreferrer',
        style: { padding: '10px 22px', fontSize: '13.5px', flex: '0 0 auto' },
      }, '❤ 请作者喝杯茶'),
    ]),
    h('div', { class: 'social-row' }, [
      h('a', {
        class: 'social-btn bili', href: 'https://b23.tv/KjzsMYe', target: '_blank', rel: 'noreferrer', title: '哔哩哔哩 · Applefish20',
        html: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M6.7 3.3 9 5.5h6l2.3-2.2c.4-.4 1-.4 1.4 0s.4 1 0 1.4L17.2 6H19a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3V9a3 3 0 0 1 3-3h1.8L5.3 4.7c-.4-.4-.4-1 0-1.4s1-.4 1.4 0ZM5 8a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V9a1 1 0 0 0-1-1H5Zm3.2 4.2c.5-.5 1.3-.5 1.8 0s.5 1.3 0 1.8-1.3.5-1.8 0-.5-1.3 0-1.8Zm5.8 0c.5-.5 1.3-.5 1.8 0s.5 1.3 0 1.8-1.3.5-1.8 0-.5-1.3 0-1.8Z"/></svg>',
      }),
      h('a', {
        class: 'social-btn douyin', href: 'https://v.douyin.com/ytZut3zfv60/', target: '_blank', rel: 'noreferrer', title: '抖音 · Applefish',
        html: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M14.5 3c.3 2 1.6 3.4 3.8 3.7v3.1a7 7 0 0 1-3.8-1.2v5.9a5.7 5.7 0 1 1-5-5.6v3.2a2.5 2.5 0 1 0 1.8 2.4V3h3.2Z"/></svg>',
      }),
      h('a', {
        class: 'social-btn kuaishou', href: 'https://www.kuaishou.com/profile/3x9gd99rj3qe85u?source=NewReco', target: '_blank', rel: 'noreferrer', title: '快手 · Applefish',
        html: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M12 3a8.5 8.5 0 1 1-8.4 9.9h3.1A5.6 5.6 0 1 0 12 6.6V3Zm0 5.2a3.3 3.3 0 1 1-3.3 3.3H5.5A6.5 6.5 0 1 0 12 5V8.2Z"/></svg>',
      }),
    ]),
    h('div', { class: 'credit-list' }, items.map((item) => {
      const logos = item.logos || (item.logo ? [item.logo] : []);
      return h('div', { class: 'credit-item' }, [
        h('div', { class: `ci-icon ${logos.length ? 'has-img' : ''} ${logos.length > 1 ? 'multi' : ''} ${item.cls || ''}` }, logos.length
          ? logos.map((src) => h('img', { src, alt: '', loading: 'lazy', style: { objectFit: item.fit || 'contain' } }))
          : (item.letter || item.name.slice(0, 1))),
        h('div', { class: 'ci-main' }, [
          h('div', { class: 'ci-name' }, item.url ? h('a', { href: item.url, target: '_blank', rel: 'noreferrer' }, item.name) : item.name),
          h('div', { class: 'ci-desc' }, item.desc),
        ]),
      ]);
    })),
  ], '以上项目版权归各自作者所有；Aplish 仅调用其公开接口。顺便说一句，开源真好。');
}

function guideCard() {
  const step = (n, title, text) => h('div', { class: 'guide-step' }, [
    h('div', { class: 'guide-num' }, String(n)),
    h('div', {}, [h('div', { class: 'guide-title' }, title), h('div', { class: 'guide-text' }, text)]),
  ]);
  return card('新手教程', [
    h('div', { class: 'guide-list' }, [
      step(1, '下载游戏版本', '左侧「版本下载」→ 点一个大版本（如 1.21）→ 选小版本 →「安装到实例」。首次会下载客户端、依赖库和资源文件。'),
      step(2, '启动游戏', '回「实例」页，选中实例 → 点「启动」。实例「内容 → 设置」可以单独分配内存、Java 和 JVM 参数。'),
      step(3, '账户与皮肤', '「账户」页添加离线 / 微软正版 / LittleSkin 第三方账户；「皮肤」页上传或从 LittleSkin 在线皮肤库下载，正版账户可同步到 Mojang。'),
      step(4, '模组与整合包', '「模组」搜索 Modrinth，「整合包」安装 mrpack；安装时选择目标实例。实例「内容 → Mod 管理」可启用/禁用/删除。'),
      step(5, '光影与材质', '「材质与光影」下载资源包/光影包；光影需要 Iris 或 OptiFine。实例「内容 → 光影与材质」管理已安装文件。'),
      step(6, '联机与开服', '「陶瓦联机」创建/加入房间；「服务器列表」收藏服务器；「开服中心」一键下载并启动服务端。'),
      step(7, '从其他启动器迁移', '左侧「迁移导入」自动扫描 PCL / HMCL / 官方启动器的 .minecraft，选择版本点「一键迁移」，会复制 mods、config、存档、光影等。'),
      step(8, '出问题怎么办', '「日志」页查看启动器/游戏日志；「反馈」页可直接把问题发到作者邮箱，并选择附带最近日志。'),
    ]),
    h('div', { class: 'callout info', style: { marginTop: '12px' } }, '小提示：所有数据都在设置 →「通用」显示的数据目录；重装启动器不会删除实例与存档。'),
  ], '第一次使用建议按顺序看一遍，遇到问题先看「日志」和「反馈」。');
}

function updateCard() {
  const s = state.settings;
  const feed = h('input', { class: 'input', value: s.updateFeedUrl || '', placeholder: 'https://你的更新源/update.json' });
  const status = h('div', { class: 'tool-result' }, '填写 update.json 地址后即可检查新版本；留空则不检查。');
  const check = h('button', { class: 'btn btn-primary', onclick: async () => {
    try {
      await save({ updateFeedUrl: feed.value.trim() });
      status.className = 'tool-result'; status.textContent = '正在检查更新…';
      const r = await api('/api/update/check');
      if (!r.configured) { status.className = 'tool-result warn'; status.textContent = '还没有配置更新地址。'; return; }
      if (!r.hasUpdate) { status.className = 'tool-result ok'; status.textContent = `已是最新版本（${r.current}）。`; return; }
      status.className = 'tool-result ok';
      status.replaceChildren(
        h('div', {}, `发现新版本 ${r.latest}（当前 ${r.current}）`),
        r.notes ? h('div', { style: { marginTop: '6px' } }, r.notes) : null,
        r.sha256Ok ? h('div', { class: 'hint', style: { marginTop: '6px', wordBreak: 'break-all' } }, `SHA256：${r.sha256}`) : null,
        r.url && r.sha256Ok
          ? h('a', { class: 'btn btn-sm btn-primary', href: r.url, target: '_blank', rel: 'noreferrer', style: { marginTop: '8px', display: 'inline-block' } }, '下载更新包')
          : h('div', { class: 'callout warn', style: { marginTop: '8px' } }, r.url ? '更新源没有提供有效的 SHA256，已禁止显示下载链接。请在 update.json 中加入 64 位 sha256。' : '更新源没有提供下载地址。'),
      );
    } catch (e) { status.className = 'tool-result err'; status.textContent = '检查失败：' + e.message; }
  } }, '检查更新');
  return card('自动更新', [
    h('div', { class: 'callout info' }, '更新检查读取一个 JSON 文件；发现新版本会给出下载按钮。更新包需要你放到可访问的网址上。'),
    h('div', { class: 'field' }, [h('label', {}, '更新源 update.json'), feed]),
    h('div', { class: 'row', style: { justifyContent: 'space-between' } }, [
      h('label', { class: 'row', style: { gap: '8px' } }, [
        switchEl(s.autoCheckUpdate, (v) => save({ autoCheckUpdate: v })),
        h('span', { class: 'small' }, '启动时自动检查更新'),
      ]),
      check,
    ]),
    status,
    h('div', { class: 'hint' }, 'update.json 示例：{"version":"4.1.3","url":"https://.../Aplish-4.1.3-win64-full.zip","sha256":"64位十六进制","notes":"更新内容"}。只接受 HTTPS；没有有效 sha256 不显示下载链接。'),
  ], '配置更新源后，启动器会在设置中检查新版本。', () => resetSection('update'));
}

function feedbackCard() {
  const categories = ['使用问题', '启动/崩溃', '下载/安装', '联机/开服', '皮肤/账户', '功能建议', '其他'];
  const category = h('select', { class: 'select' }, categories.map((c) => h('option', { value: c }, c)));
  const contact = h('input', { class: 'input', placeholder: '你的 QQ / 邮箱（可选，方便回复）' });
  const message = h('textarea', { class: 'textarea', rows: 6, placeholder: '请描述你遇到的问题：版本号、操作步骤、报错文字。' });
  const withLogs = switchEl(false);
  const status = h('div', { class: 'tool-result' }, '可以直接用邮件发送，或尝试启动器自动发送；邮箱地址不会显示在界面中。');

  const bodyText = () => [
    `反馈类型：${category.value}`,
    `联系方式：${contact.value.trim() || '未填写'}`,
    '启动器版本：4.1.2',
    '',
    message.value.trim(),
    withLogs.querySelector('input')?.checked ? '\n（附：启动器最近日志可在设置 → 日志中导出）' : '',
  ].join('\n');

  const mailUrl = () => `mailto:${'pakagchong@qq.com'}?subject=${encodeURIComponent('[Aplish 反馈] ' + category.value)}&body=${encodeURIComponent(bodyText())}`;

  const mailBtn = h('button', { class: 'btn btn-primary', onclick: () => {
    if (message.value.trim().length < 5) { status.className = 'tool-result err'; status.textContent = '请至少写 5 个字。'; return; }
    const url = mailUrl();
    if (window.desktopWindow?.openExternal) window.desktopWindow.openExternal(url);
    else window.location.href = url;
    status.className = 'tool-result ok';
    status.textContent = '已打开邮件客户端，确认内容后发送即可。';
  } }, '用邮件发送');

  const sendBtn = h('button', { class: 'btn', onclick: async () => {
    if (message.value.trim().length < 5) { status.className = 'tool-result err'; status.textContent = '请至少写 5 个字。'; return; }
    sendBtn.disabled = true; sendBtn.textContent = '发送中…'; status.className = 'tool-result'; status.textContent = '正在尝试自动发送…';
    try {
      const r = await api('/api/feedback', {
        method: 'POST',
        body: { category: category.value, contact: contact.value.trim(), message: message.value.trim(), withLogs: !!withLogs.querySelector('input')?.checked, version: '4.1.2' },
      });
      if (r.ok) {
        status.className = 'tool-result ok';
        status.textContent = `已发送（编号 ${r.id}）。感谢你的反馈！`;
        message.value = '';
        toastOk('反馈已发送', '作者会尽快查看');
      } else {
        status.className = 'tool-result warn';
        status.textContent = r.activation
          ? '自动发送通道首次使用需要激活，暂时不可用。请点「用邮件发送」，内容已经填好。'
          : '自动发送没有成功，请点「用邮件发送」作为备用方式。';
      }
    } catch (e) {
      status.className = 'tool-result err';
      status.textContent = '自动发送失败，请点「用邮件发送」。';
    } finally { sendBtn.disabled = false; sendBtn.textContent = '尝试自动发送'; }
  } }, '尝试自动发送');

  return card('反馈建议', [
    h('div', { class: 'callout info' }, '反馈会发送到作者邮箱（地址已隐藏）。请勿填写账号密码或令牌。'),
    h('div', { class: 'field' }, [h('label', {}, '问题类型'), category]),
    h('div', { class: 'field' }, [h('label', {}, '联系方式'), contact]),
    h('div', { class: 'field' }, [h('label', {}, '问题描述'), message]),
    h('div', { class: 'row', style: { justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' } }, [
      h('label', { class: 'row', style: { gap: '8px' } }, [withLogs, h('span', { class: 'small' }, '附带最近日志（帮助定位）')]),
      h('div', { class: 'row' }, [sendBtn, mailBtn]),
    ]),
    status,
  ], '推荐直接点「用邮件发送」，兼容性最好；自动发送通道可能需要作者先激活。');
}

function disclaimerCard() {
  return card('使用条款', [
    h('div', { class: 'col', style: { gap: '10px', fontSize: '12.5px', color: 'var(--text-dim)', lineHeight: '1.8' } }, [
      h('p', {}, '1. Aplish 是第三方《我的世界》启动器，与 Mojang Studios、Microsoft 没有任何隶属关系。'),
      h('p', {}, '2. 《Minecraft》版权归 Mojang Studios 所有。请通过官方渠道购买正版，本程序不提供游戏本体。'),
      h('p', {}, '3. 离线账户、第三方皮肤站与镜像源均由第三方提供，其可用性与合规性不受本程序控制；使用离线模式可能违反部分服务器规则，请自行判断。'),
      h('p', {}, '4. 陶瓦联机（Terracotta）以 AGPL-3.0-or-later 许可发布，本程序仅通过其公开 HTTP API 调用，未修改其二进制，并在界面中注明版权。'),
      h('p', {}, '5. 本程序按「现状」提供，作者不对数据丢失、账号风险或服务器封禁承担责任；请定期备份存档。'),
      h('p', {}, '6. 本程序不收集、不上传任何账号令牌或个人数据；所有配置与令牌仅保存在本机数据目录。'),
      h('p', {}, '7. 地图、投影、材质、光影、模组与整合包可能来自 CurseForge、Modrinth、Planet Minecraft、我的世界中文站、ResourcePack.net、Minecraft Maps、ShadersMods、MCIMG 等第三方站点。这些内容由第三方提供，本程序不存储、不代理、不审核，也不保证其安全性、完整性或版权合规；下载后请自行查毒并遵守对应站点条款。'),
      h('p', {}, '8. 本程序不收集姓名、手机号、身份证、位置、通讯录等个人信息，也不包含行为统计或遥测上报。日志、账户、皮肤与存档仅保存在本机，除你主动发起的网络请求外不会外传。'),
      h('p', {}, '9. 请通过 Mojang / Microsoft 官方渠道购买并游玩《Minecraft》。第三方下载资源的版权归原作者所有，请勿将资源用于商业用途或二次分发。'),
      h('p', {}, '10. 继续使用本程序即表示你理解并同意：因使用第三方资源、离线账户、第三方登录或镜像源产生的风险由你自行承担。'),
    ]),
  ], '使用本程序即表示你已阅读并同意以上说明。');
}

function sectionCards(tab) {
  switch (tab) {
    case 'appearance': return [appearanceCard()];
    case 'java': return [javaCard()];
    case 'download': return [downloadCard()];
    case 'account': return [accountCard()];
    case 'guide': return [guideCard()];
    case 'feedback': return [feedbackCard()];
    case 'update': return [updateCard()];
    case 'credits': return [creditsCard()];
    case 'about': return [aboutCard(), disclaimerCard()];
    default: return [generalCard()];
  }
}

export default {
  async render(el, ctx) {
    view = el; ctxRef = ctx;
    const requested = ctx.route === 'toolbox' ? 'toolbox' : (ctx.param || '');
    if (requested && TABS.some((t) => t.key === requested)) activeTab = requested;
    else if (!TABS.some((t) => t.key === activeTab)) activeTab = 'general';
    view.innerHTML = '';

    const menu = h('div', { class: 'settings-menu' }, TABS.map((t) => h('button', {
      class: `settings-tab ${t.key === activeTab ? 'active' : ''}`,
      dataset: { key: t.key },
      onclick: () => {
        activeTab = t.key;
        for (const b of menu.querySelectorAll('button')) b.classList.toggle('active', b.dataset.key === activeTab);
        renderContent();
      },
    }, [h('span', { class: 'settings-icon', html: icon(t.icon, 17) }), h('span', {}, t.label)])));

    const content = h('div', { class: 'settings-content' });
    const renderContent = () => {
      const tab = TABS.find((t) => t.key === activeTab) || TABS[0];
      content.replaceChildren(
        h('div', { class: 'settings-content-title' }, [h('h2', {}, tab.label)]),
        ...sectionCards(activeTab),
      );
      content.scrollTop = 0;
    };

    view.append(h('div', { class: 'settings-layout' }, [menu, content]));
    renderContent();
    // Java 扫描和媒体列表可能较慢，不阻塞设置页首屏；完成后只在对应页刷新。
    Promise.all([loadJava(), loadMedia()]).then(() => {
      if (activeTab === 'java' || activeTab === 'appearance') renderContent();
    }).catch(() => { /* 页面已渲染，错误由各卡片展示空状态 */ });
  },
  destroy() { view = null; ctxRef = null; },
};
