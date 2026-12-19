/* ================= 本地音乐 / 平台网页播放器 ================= */
import { h, modal, toast, toastOk, toastErr, confirmDialog } from './ui.js';
import { api, state } from './state.js';

const audio = new Audio();
audio.volume = 0.8;
audio.preload = 'metadata';
audio.addEventListener('loadedmetadata', () => { if (els) render(); });
const ENABLE_THIRD_PARTY = false;

let playlist = [];
let index = -1;
let panel = null;
let closePanel = null;
let els = null;
let libraryLoaded = false;
let libraryLoading = null;
let persistentWebview = null;
let repeatMode = 'off';
let shuffleMode = false;
let shuffleHistory = [];
let lyricLines = [];
let lyricIndex = -1;
let lyricRaw = '';
let floatingLyrics = null;
let floatingEnabled = false;

let musicPrefs = null;

function getPrefs() {
  if (!musicPrefs) musicPrefs = { ...(state.settings?.musicPrefs || {}) };
  return musicPrefs;
}

function pref(key, fallback) {
  const value = getPrefs()[key];
  return value === undefined ? fallback : value;
}

function setPref(key, value) {
  const p = getPrefs();
  if (value === undefined) delete p[key];
  else p[key] = value;
  try { if (state.settings) state.settings.musicPrefs = { ...p }; } catch { /* ignore */ }
  api('/api/settings', { method: 'PATCH', body: { musicPrefs: { ...p } } }).catch(() => {});
}

function applyPrefs() {
  floatingEnabled = pref('floating', false) === true;
  const rp = pref('repeat', 'off');
  repeatMode = ['off', 'all', 'one'].includes(rp) ? rp : 'off';
  shuffleMode = pref('shuffle', false) === true;
}

function fmtTime(value) {
  const sec = Math.max(0, Math.floor(Number(value) || 0));
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}

function currentTrack() {
  return playlist[index] || null;
}

function defaultMusicUrl() {
  return pref('default', '');
}

function setDefaultMusic(track) {
  if (!track) return;
  if (defaultMusicUrl() === track.url) {
    setPref('default', undefined);
    toastOk('已取消默认音乐', '打开启动器将不再自动播放这首歌');
    render();
    return;
  }
  setPref('default', track.url);
  toastOk('已设为默认音乐', `打开启动器会自动播放：${track.title}`);
  render();
}

async function loadLibrary() {
  applyPrefs();
  if (libraryLoaded) return;
  if (libraryLoading) return libraryLoading;
  libraryLoading = (async () => {
    try {
      const r = await api('/api/music/list');
      const existing = new Set(playlist.map((t) => t.url));
      for (const f of (r.files || [])) {
        if (existing.has(f.url)) continue;
        playlist.push({
          title: String(f.name || '').replace(/^track-\d+-[a-z0-9]+-?/i, '').replace(/\.[^.]+$/, '') || '本地音乐',
          url: f.url,
          size: Number(f.size) || 0,
          lyrics: f.lyrics || '',
        });
      }
    } catch { /* 离线时本次导入仍可用 */ }
    libraryLoaded = true;
    libraryLoading = null;
  })();
  return libraryLoading;
}

function setButtonState() {
  const btn = document.getElementById('btn-music');
  if (!btn) return;
  const playing = !audio.paused && !!audio.src;
  btn.classList.toggle('music-playing', playing);
  btn.setAttribute('aria-label', playing ? '音乐 · 正在播放' : '音乐');
}

/* ---------------- 歌词 ---------------- */
function parseLrc(text) {
  const lines = [];
  for (const raw of String(text || '').split(/\r?\n/)) {
    const stamps = [...raw.matchAll(/\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g)];
    if (!stamps.length) continue;
    const lyric = raw.replace(/\[[^\]]*\]/g, '').trim();
    if (!lyric) continue;
    for (const m of stamps) {
      const fraction = (m[3] || '0').padEnd(3, '0').slice(0, 3);
      lines.push({ ms: Number(m[1]) * 60000 + Number(m[2]) * 1000 + Number(fraction), text: lyric });
    }
  }
  lines.sort((a, b) => a.ms - b.ms);
  for (let i = 0; i < lines.length; i++) lines[i].end = lines[i + 1]?.ms ?? lines[i].ms + 8000;
  return lines;
}

function lyricKey(track) {
  return track ? `aplish.music.lyrics:${track.url}` : '';
}

function renderLyricBox() {
  if (!els?.lyrics) return;
  if (!lyricLines.length) {
    els.lyrics.replaceChildren(h('div', { class: 'music-empty' }, '暂无歌词。点「导入 LRC」为当前歌曲添加歌词。'));
    return;
  }
  els.lyrics.replaceChildren(...lyricLines.map((line, i) => h('div', {
    class: 'music-lyric-line',
    dataset: { lyric: String(i) },
    onclick: () => { audio.currentTime = line.ms / 1000; updateLyrics(true); },
  }, line.text)));
}

function setLyrics(raw) {
  lyricRaw = String(raw || '');
  lyricLines = parseLrc(lyricRaw);
  // 有些文件内嵌的是无时间轴歌词，至少把文本显示出来。
  if (!lyricLines.length && lyricRaw.trim()) {
    lyricLines = [{ ms: 0, end: 0, text: lyricRaw.trim() }];
  }
  lyricIndex = -1;
  renderLyricBox();
  updateLyrics(true);
}

function loadLyricsFor(track) {
  let raw = '';
  try { raw = track ? localStorage.getItem(lyricKey(track)) || '' : ''; } catch { /* ignore */ }
  if (!raw && track?.lyrics) raw = track.lyrics;
  setLyrics(raw);
}

function activeLyricIndex(ms) {
  let lo = 0;
  let hi = lyricLines.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lyricLines[mid].ms <= ms) { found = mid; lo = mid + 1; }
    else hi = mid - 1;
  }
  return found;
}

function updateLyrics(force = false) {
  const ms = (Number(audio.currentTime) || 0) * 1000;
  const nextIndex = activeLyricIndex(ms);
  if (!force && nextIndex === lyricIndex) return;
  lyricIndex = nextIndex;
  if (els?.lyrics) {
    for (const line of els.lyrics.querySelectorAll('.music-lyric-line')) {
      line.classList.toggle('active', Number(line.dataset.lyric) === lyricIndex);
    }
    els.lyrics.querySelector('.music-lyric-line.active')?.scrollIntoView({ block: 'nearest' });
  }
  if (!floatingLyrics) return;
  const nowEl = floatingLyrics.querySelector('.floating-lyrics-now');
  const text = lyricLines[lyricIndex]?.text || currentTrack()?.title || '本地音乐';
  if (nowEl && nowEl.textContent !== text) {
    nowEl.textContent = text;
    floatingLyrics.classList.remove('line-swap');
    void floatingLyrics.offsetWidth;
    floatingLyrics.classList.add('line-swap');
  }
  const nextEl = floatingLyrics.querySelector('.floating-lyrics-next');
  if (nextEl) nextEl.textContent = '';
}

function ensureFloatingLyrics() {
  if (floatingLyrics) return floatingLyrics;
  floatingLyrics = h('div', { class: 'floating-lyrics', hidden: true }, [
    h('div', { class: 'floating-lyrics-now' }, '本地音乐'),
    h('div', { class: 'floating-lyrics-next' }, '还没有播放音乐'),
  ]);
  floatingLyrics.style.position = 'fixed';
  document.body.append(floatingLyrics);
  const pinFloating = () => {
    if (!floatingLyrics || floatingLyrics.hidden) return;
    floatingLyrics.style.position = 'fixed';
    floatingLyrics.style.transform = 'none';
  };
  document.addEventListener('scroll', pinFloating, true);
  window.addEventListener('wheel', () => requestAnimationFrame(pinFloating), { passive: true });
  let dragging = false, sx = 0, sy = 0, ox = 0, oy = 0;
  floatingLyrics.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    dragging = true; sx = e.clientX; sy = e.clientY;
    const r = floatingLyrics.getBoundingClientRect();
    ox = r.left; oy = r.top;
    floatingLyrics.classList.add('dragging');
    floatingLyrics.setPointerCapture?.(e.pointerId);
  });
  floatingLyrics.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const left = Math.max(8, Math.min(window.innerWidth - floatingLyrics.offsetWidth - 8, ox + e.clientX - sx));
    const top = Math.max(8, Math.min(window.innerHeight - floatingLyrics.offsetHeight - 8, oy + e.clientY - sy));
    floatingLyrics.style.left = `${left}px`;
    floatingLyrics.style.top = `${top}px`;
    floatingLyrics.style.bottom = 'auto';
  });
  const end = () => {
    dragging = false;
    floatingLyrics.classList.remove('dragging');
    const r = floatingLyrics.getBoundingClientRect();
    const posKey = document.documentElement.dataset.layout === 'new' ? 'floatingPosNew' : 'floatingPos';
    setPref(posKey, {
      x: r.left / Math.max(1, window.innerWidth),
      y: r.top / Math.max(1, window.innerHeight),
    });
  };
  floatingLyrics.addEventListener('pointerup', end);
  floatingLyrics.addEventListener('pointercancel', end);
  window.addEventListener('resize', () => {
    if (!floatingLyrics || floatingLyrics.hidden) return;
    const r = floatingLyrics.getBoundingClientRect();
    if (r.right > window.innerWidth) floatingLyrics.style.left = `${Math.max(8, window.innerWidth - r.width - 8)}px`;
    if (r.bottom > window.innerHeight) floatingLyrics.style.top = `${Math.max(8, window.innerHeight - r.height - 8)}px`;
  });
  return floatingLyrics;
}

function setFloatingEnabled(on) {
  floatingEnabled = on;
  setPref('floating', on);
  if (on) {
    ensureFloatingLyrics().hidden = false;
    if (!floatingLyrics.style.left) {
      const isNewLayout = document.documentElement.dataset.layout === 'new';
      const saved = pref(isNewLayout ? 'floatingPosNew' : 'floatingPos', null);
      const width = floatingLyrics.offsetWidth || 360;
      const height = floatingLyrics.offsetHeight || 44;
      const left = saved && Number.isFinite(saved.x) ? saved.x * window.innerWidth
        : (isNewLayout ? 112 : (window.innerWidth - width) / 2);
      const top = saved && Number.isFinite(saved.y) ? saved.y * window.innerHeight
        : (isNewLayout ? window.innerHeight - 136 : window.innerHeight * 0.44);
      floatingLyrics.style.left = `${Math.max(8, Math.min(window.innerWidth - width - 8, left))}px`;
      floatingLyrics.style.top = `${Math.max(8, Math.min(window.innerHeight - height - 8, top))}px`;
      floatingLyrics.style.bottom = 'auto';
    }
    updateLyrics(true);
  } else if (floatingLyrics) {
    floatingLyrics.hidden = true;
  }
}

/* ---------------- 播放 ---------------- */
function playAt(i) {
  if (!playlist.length) return;
  index = (i + playlist.length) % playlist.length;
  const track = playlist[index];
  if (!track) return;
  loadLyricsFor(track);
  audio.src = track.url;
  setPref('last', track.url);
  audio.play().then(() => { setButtonState(); render(); }).catch((e) => {
    toastErr('无法播放', e.message || '浏览器拒绝了播放请求');
  });
}

function togglePlay() {
  if (!playlist.length) { toast({ kind: 'info', title: '还没有音乐', message: '先添加本地音频文件' }); return; }
  if (!audio.src) { playAt(index >= 0 ? index : 0); return; }
  if (audio.paused) audio.play().catch((e) => toastErr('播放失败', e.message));
  else audio.pause();
}

function next(auto = false) {
  if (!playlist.length) return;
  if (auto && repeatMode === 'one') {
    audio.currentTime = 0;
    audio.play().catch(() => {});
    return;
  }
  if (shuffleMode && playlist.length > 1) {
    let target;
    do { target = Math.floor(Math.random() * playlist.length); } while (target === index);
    shuffleHistory.push(index);
    playAt(target);
    return;
  }
  if (index < playlist.length - 1) { playAt(index + 1); return; }
  if (repeatMode === 'all') playAt(0);
  else if (!auto) toast({ kind: 'info', title: '已经是最后一首', message: '开启列表循环可以回到第一首。', timeout: 2200 });
}

function prev() {
  if (!playlist.length) return;
  if (shuffleMode && shuffleHistory.length) { playAt(shuffleHistory.pop()); return; }
  if (index > 0) playAt(index - 1);
  else if (repeatMode === 'all') playAt(playlist.length - 1);
  else playAt(0);
}

audio.addEventListener('ended', () => next(true));
audio.addEventListener('timeupdate', () => updateLyrics());
let lastFloatingLayout = '';
document.addEventListener('aplish:appearance', () => {
  const layout = document.documentElement.dataset.layout || 'original';
  if (layout === lastFloatingLayout) return;
  lastFloatingLayout = layout;
  if (floatingLyrics && floatingEnabled) {
    floatingLyrics.style.left = '';
    floatingLyrics.style.top = '';
    setFloatingEnabled(true);
  }
});

async function addFiles(files) {
  const list = [...files].filter((f) => /^audio\//i.test(f.type) || /\.(mp3|m4a|aac|ogg|wav|flac|opus|webm)$/i.test(f.name));
  if (!list.length) { toastErr('没有音频文件', '请选择 mp3 / m4a / ogg / wav / flac 等音频'); return; }
  let added = 0;
  for (const file of list) {
    try {
      const fd = new FormData();
      fd.append('file', file, file.name || 'track.mp3');
      const r = await api('/api/music/upload', {
        method: 'POST', body: fd,
        headers: { 'x-filename': encodeURIComponent(file.name || 'track.mp3') },
      });
      playlist.push({
        title: file.name.replace(/\.[^.]+$/, ''),
        url: r.url,
        size: file.size,
        lyrics: r.lyrics || '',
      });
      added += 1;
    } catch (e) {
      toastErr('添加失败', `${file.name}：${e.message}`);
    }
  }
  if (!added) return;
  toast({ kind: 'success', title: '已加入播放列表', message: `${added} 首本地音乐，已保存到本地音乐库` });
  if (index < 0) playAt(0);
  else render();
}

async function removeAt(i) {
  const track = playlist[i];
  if (!track) return;
  const localFile = /^\/media\/music\//i.test(track.url);
  if (!await confirmDialog({
    title: '移除本地音乐',
    message: localFile ? `从播放列表移除「${track.title}」并删除已上传的本地音乐文件？删除后无法恢复。` : `从播放列表移除「${track.title}」？`,
    okText: localFile ? '移除并删除文件' : '移除', danger: true,
  })) return;
  if (defaultMusicUrl() === track.url) setPref('default', undefined);
  if (i === index) {
    audio.pause();
    audio.removeAttribute('src');
  }
  if (/^blob:/i.test(track.url)) URL.revokeObjectURL(track.url);
  else if (/^\/media\/music\//i.test(track.url)) {
    api('/api/music/delete', { method: 'POST', body: { url: track.url } }).catch(() => {});
  }
  playlist.splice(i, 1);
  if (i === index) {
    index = playlist.length ? Math.min(i, playlist.length - 1) : -1;
    if (index >= 0) playAt(index);
  } else if (i < index) index--;
  render();
}

function render() {
  if (!els) return;
  const track = currentTrack();
  if (els.now) els.now.textContent = track ? track.title : '还没有播放的音乐';
  if (els.time) els.time.textContent = `${fmtTime(audio.currentTime)} / ${fmtTime(audio.duration)}`;
  if (els.play) els.play.textContent = audio.paused ? '播放' : '暂停';
  if (els.seek) els.seek.value = audio.duration ? String(Math.round((audio.currentTime / audio.duration) * 1000)) : '0';
  if (els.count) els.count.textContent = `${playlist.length} 首`;
  if (els.list) {
    els.list.replaceChildren(...(playlist.length ? playlist.map((t, i) => h('div', {
      class: `music-track ${i === index ? 'active' : ''}`,
      'aria-current': i === index ? 'true' : undefined,
    }, [
      h('button', {
        class: 'music-track-play',
        'aria-label': i === index ? (audio.paused ? '继续播放' : '暂停') : '播放',
        onclick: () => (i === index ? togglePlay() : playAt(i)),
      }, i === index && !audio.paused ? '❚❚' : '▶'),
      h('div', { class: 'music-track-main' }, [
        h('div', { class: 'music-track-title ellipsis' }, t.title),
        h('div', { class: 'music-track-sub' }, i === index
          ? (audio.paused ? '当前曲目 · 已暂停' : '当前曲目 · 正在播放')
          : `${(t.size / 1024 / 1024).toFixed(1)} MB`),
      ]),
      i === index ? h('span', { class: 'music-now-badge' }, audio.paused ? '已暂停' : '正在播放') : null,
      h('button', {
        class: `music-default ${defaultMusicUrl() === t.url ? 'on' : ''}`,
        'aria-label': defaultMusicUrl() === t.url ? '取消默认启动音乐' : '设为默认启动音乐',
        onclick: () => setDefaultMusic(t),
      }, defaultMusicUrl() === t.url ? '默认 ✓' : '设为默认'),
      h('button', { class: 'icon-btn', 'aria-label': '移除', onclick: () => removeAt(i) }, '×'),
    ])) : [h('div', { class: 'music-empty' }, '还没有本地音乐。点「添加本地音乐」选择文件。')]));
    requestAnimationFrame(() => {
      els?.list?.querySelector('.music-track.active')?.scrollIntoView({ block: 'nearest' });
    });
  }
  setButtonState();
}

/* ---------------- 面板 ---------------- */
function makeMusicModalDraggable(el) {
  const head = el.querySelector('.modal-head');
  if (!head) return;
  let dragging = false, sx = 0, sy = 0, left = 0, top = 0;
  head.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    const r = el.getBoundingClientRect();
    el.style.position = 'fixed';
    el.style.margin = '0';
    el.style.left = `${r.left}px`;
    el.style.top = `${r.top}px`;
    el.style.transform = 'none';
    dragging = true; sx = e.clientX; sy = e.clientY; left = r.left; top = r.top;
    el.classList.add('dragging');
    head.setPointerCapture?.(e.pointerId);
  });
  head.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const r = el.getBoundingClientRect();
    el.style.left = `${Math.max(8, Math.min(window.innerWidth - r.width - 8, left + e.clientX - sx))}px`;
    el.style.top = `${Math.max(8, Math.min(window.innerHeight - r.height - 8, top + e.clientY - sy))}px`;
  });
  const end = () => { dragging = false; el.classList.remove('dragging'); };
  head.addEventListener('pointerup', end);
  head.addEventListener('pointercancel', end);
}

function openExternal(url) {
  if (window.desktopWindow?.openExternal) window.desktopWindow.openExternal(url);
  else window.open(url, '_blank', 'noopener');
}

export async function openMusicPlayer() {
  if (closePanel) { closePanel(); closePanel = null; }
  await loadLibrary();

  const fileInput = h('input', {
    type: 'file', accept: 'audio/*,.mp3,.m4a,.aac,.ogg,.wav,.flac,.opus,.webm', multiple: true,
    style: { display: 'none' },
    onchange: (e) => { addFiles(e.target.files || []); e.target.value = ''; },
  });
  const lrcInput = h('input', {
    type: 'file', accept: '.lrc,.txt,text/plain', style: { display: 'none' },
    onchange: async (e) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      try {
        let text = await file.text();
        if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
        const track = currentTrack();
        if (track) {
          track.lyrics = text;
          try { localStorage.setItem(lyricKey(track), text); } catch { /* ignore */ }
          await api('/api/music/lyrics', { method: 'POST', body: { url: track.url, text } }).catch(() => {});
        }
        setLyrics(text);
        toastOk('歌词已导入', file.name);
      } catch (err) { toastErr('歌词导入失败', err.message); }
    },
  });

  els = {
    now: h('div', { class: 'music-now-title ellipsis' }, '还没有播放的音乐'),
    time: h('div', { class: 'music-time' }, '0:00 / 0:00'),
    play: h('button', { class: 'btn btn-primary btn-sm', onclick: togglePlay }, '播放'),
    seek: h('input', {
      type: 'range', class: 'music-seek', min: 0, max: 1000, step: 1, value: 0,
      'aria-label': '播放进度',
      oninput: (e) => {
        if (!Number.isFinite(audio.duration) || !audio.duration) return;
        audio.currentTime = (Number(e.target.value) / 1000) * audio.duration;
        updateLyrics(true);
      },
    }),
    count: h('span', { class: 'hint' }, '0 首'),
    list: h('div', { class: 'music-list' }),
    lyrics: h('div', { class: 'music-lyrics' }),
  };

  const lrcBtn = h('button', { class: 'btn btn-sm', onclick: () => lrcInput.click() }, '导入 LRC');
  const floatBtn = h('button', {
    class: `btn btn-sm ${floatingEnabled ? 'btn-primary' : ''}`,
    onclick: () => {
      setFloatingEnabled(!floatingEnabled);
      floatBtn.classList.toggle('btn-primary', floatingEnabled);
    },
  }, '桌面歌词');

  const modeText = () => repeatMode === 'one' ? '单曲循环' : repeatMode === 'all' ? '列表循环' : '顺序播放';
  const repeatBtn = h('button', { class: 'btn btn-sm' }, modeText());
  const shuffleBtn = h('button', { class: 'btn btn-sm' }, '随机');
  const syncModeButtons = () => {
    repeatBtn.textContent = modeText();
    repeatBtn.classList.toggle('btn-primary', repeatMode !== 'off');
    shuffleBtn.classList.toggle('btn-primary', shuffleMode);
  };
  repeatBtn.addEventListener('click', () => {
    repeatMode = repeatMode === 'off' ? 'all' : repeatMode === 'all' ? 'one' : 'off';
    setPref('repeat', repeatMode);
    syncModeButtons();
    toast({ kind: 'info', title: '播放模式', message: modeText(), timeout: 1800 });
  });
  shuffleBtn.addEventListener('click', () => {
    shuffleMode = !shuffleMode;
    if (!shuffleMode) shuffleHistory = [];
    setPref('shuffle', shuffleMode);
    syncModeButtons();
    toast({ kind: 'info', title: '随机播放', message: shuffleMode ? '已开启' : '已关闭', timeout: 1800 });
  });
  syncModeButtons();

  const localPane = h('div', { class: 'music-pane' }, [
    h('div', { class: 'music-head' }, [
      h('div', { class: 'music-art' }, '♫'),
      h('div', { class: 'grow' }, [
        els.now,
        h('div', { class: 'music-sub' }, '本地音乐 · 关闭窗口后仍会继续播放'),
      ]),
      h('button', { class: 'btn btn-sm', onclick: () => fileInput.click() }, '添加本地音乐'),
    ]),
    els.seek,
    h('div', { class: 'music-controls' }, [
      h('button', { class: 'btn btn-sm', onclick: prev }, '上一首'),
      els.play,
      h('button', { class: 'btn btn-sm', onclick: () => next(false) }, '下一首'),
      repeatBtn,
      shuffleBtn,
      h('div', { class: 'spacer' }),
      els.time,
    ]),
    h('div', { class: 'music-list-head' }, [
      h('div', { class: 'panel-title' }, '播放列表'),
      els.count,
    ]),
    els.list,
    h('div', { class: 'music-lyrics-head' }, [
      h('div', { class: 'panel-title' }, '歌词'),
      h('div', { class: 'spacer' }),
      lrcBtn,
      floatBtn,
    ]),
    els.lyrics,
    lrcInput,
    ENABLE_THIRD_PARTY ? h('div', { class: 'callout info', style: { marginTop: '12px' } }, [
      h('strong', { style: { whiteSpace: 'nowrap' } }, '平台说明'),
      h('div', { class: 'hint', style: { marginTop: '4px' } }, '顶部可以切换到各平台官方网页。登录、会员和播放都在官方页面内完成，启动器不保存账号，也不绕过 VIP 限制。'),
    ]) : null,
    h('div', { class: 'callout info', style: { marginTop: '10px' } }, [
      h('div', { class: 'row', style: { justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } }, [
        h('div', {}, [
          h('strong', { style: { whiteSpace: 'nowrap' } }, 'Mineradio · 外部播放器'),
          h('div', { class: 'hint', style: { marginTop: '4px' } }, 'Mineradio 是独立的开源沉浸式播放器，音源和账号由它自己管理；启动器不内嵌它的曲库，可从这里打开它的发布页。'),
        ]),
        h('button', { class: 'btn btn-sm', type: 'button', onclick: () => openExternal('https://github.com/XxHuberrr/Mineradio-paused/releases') }, '打开 Mineradio 发布页 ↗'),
      ]),
    ]),
    fileInput,
  ]);

  const platforms = ENABLE_THIRD_PARTY ? [
    { id: 'local', name: '本地音乐', url: '' },
    { id: 'qq', name: 'QQ 音乐', url: 'https://y.qq.com/' },
    { id: 'netease', name: '网易云音乐', url: 'https://music.163.com/' },
    { id: 'kugou', name: '酷狗音乐', url: 'https://www.kugou.com/' },
    { id: 'kuwo', name: '酷我音乐', url: 'https://www.kuwo.cn/' },
    { id: 'migu', name: '咪咕音乐', url: 'https://music.migu.cn/' },
    { id: 'spotify', name: 'Spotify', url: 'https://open.spotify.com/' },
    { id: 'apple', name: 'Apple Music', url: 'https://music.apple.com/' },
    { id: 'youtube', name: 'YouTube Music', url: 'https://music.youtube.com/' },
  ] : [{ id: 'local', name: '本地音乐', url: '' }];
  const platformTabs = h('div', { class: 'music-platforms', hidden: !ENABLE_THIRD_PARTY });
  const platformUrl = h('span', { class: 'hint ellipsis' });
  const webFrame = h('div', { class: 'music-web-frame' });
  const webStatus = h('div', { class: 'music-web-status' }, '选择一个平台，在启动器内登录和播放。');
  const webPane = h('div', { class: 'music-pane music-web-pane', hidden: true }, [
    h('div', { class: 'music-web-toolbar' }, [
      platformUrl,
      h('button', { class: 'btn btn-sm', onclick: () => { if (webview?.reload) webview.reload(); } }, '刷新'),
      h('button', { class: 'btn btn-sm', onclick: () => openExternal(platformUrl.dataset.url || '') }, '在浏览器打开'),
    ]),
    webFrame,
    webStatus,
  ]);

  let webHost = document.getElementById('music-web-host');
  if (!webHost) {
    webHost = h('div', { id: 'music-web-host', class: 'music-web-host' });
    document.body.append(webHost);
  }
  let webview = persistentWebview;
  let activePlatform = 'local';
  if (webview?.executeJavaScript) {
    webview.executeJavaScript('document.querySelectorAll("audio,video").forEach(m => m.pause())').catch(() => {});
  }

  const setPlatform = (id) => {
    activePlatform = id;
    for (const btn of platformTabs.querySelectorAll('button')) btn.classList.toggle('active', btn.dataset.platform === id);
    const item = platforms.find((p) => p.id === id) || platforms[0];
    localPane.hidden = id !== 'local';
    webPane.hidden = id === 'local';
    platformUrl.dataset.url = item.url;
    platformUrl.textContent = item.url || '本地音乐';
    if (id === 'local') {
      try {
        if (webview?.executeJavaScript) webview.executeJavaScript('document.querySelectorAll("audio,video").forEach(m => m.pause())').catch(() => {});
      } catch { /* ignore */ }
      return;
    }
    audio.pause();
    setButtonState();
    webStatus.className = 'music-web-status';
    webStatus.textContent = '正在连接 ' + item.name + '…';
    if (!webview) {
      const candidate = document.createElement('webview');
      if (typeof candidate.loadURL !== 'function') {
        webStatus.className = 'music-web-status err';
        webStatus.textContent = '当前环境不支持内嵌网页，请点「在浏览器打开」。';
        return;
      }
      webview = candidate;
      webview.className = 'music-webview';
      webview.setAttribute('partition', 'persist:aplish-music-platforms');
      webview.setAttribute('allowpopups', 'false');
      webview.setAttribute('webpreferences', 'contextIsolation=yes, nodeIntegration=no, sandbox=yes, backgroundThrottling=no');
      webview.addEventListener('did-start-loading', () => {
        webStatus.className = 'music-web-status';
        webStatus.textContent = '正在加载 ' + (platforms.find((p) => p.id === activePlatform)?.name || '') + '…';
      });
      webview.addEventListener('did-stop-loading', () => {
        try { webview.setZoomFactor?.(0.82); } catch { /* ignore */ }
        webStatus.className = 'music-web-status ok';
        webStatus.textContent = '已加载 · 登录和 VIP 播放由平台官方网页处理';
      });
      webview.addEventListener('did-fail-load', (e) => {
        if (e.errorCode === -3) return;
        webStatus.className = 'music-web-status err';
        webStatus.textContent = '加载失败，可点「在浏览器打开」。';
      });
    }
    if (webview.parentElement !== webFrame) webFrame.append(webview);
    try { webview.setZoomFactor?.(0.82); } catch { /* ignore */ }
    if (webview.src !== item.url) webview.src = item.url;
  };
  for (const p of platforms) {
    platformTabs.append(h('button', {
      class: `music-platform-tab ${p.id === 'local' ? 'active' : ''}`,
      dataset: { platform: p.id },
      onclick: () => setPlatform(p.id),
    }, p.name));
  }

  const body = h('div', { class: 'music-player' }, [platformTabs, localPane, webPane]);
  const m = modal({
    title: '音乐',
    wide: true,
    body,
    actions: [{ label: '关闭', kind: 'primary' }],
    beforeClose: () => {
      if (webview && webview.isConnected) {
        persistentWebview = webview;
        webHost.append(webview);
      }
    },
    onClose: () => { panel = null; closePanel = null; els = null; },
  });
  panel = m;
  closePanel = m.close;
  m.el.classList.add('music-modal');
  makeMusicModalDraggable(m.el);

  if (playlist.length) {
    if (index < 0) {
      let last = '';
      try { last = pref('last', ''); } catch { /* ignore */ }
      const found = last ? playlist.findIndex((t) => t.url === last) : -1;
      index = found >= 0 ? found : 0;
    }
    if (index >= 0 && index < playlist.length) {
      if (!audio.src) audio.src = playlist[index].url;
    }
  }
  loadLyricsFor(currentTrack());
  if (floatingEnabled) setFloatingEnabled(true);
  render();
  audio.onplay = () => { setButtonState(); render(); };
  audio.onpause = () => { setButtonState(); render(); };
  audio.ontimeupdate = () => {
    updateLyrics();
    if (!els) return;
    els.time.textContent = `${fmtTime(audio.currentTime)} / ${fmtTime(audio.duration)}`;
    els.seek.value = audio.duration ? String(Math.round((audio.currentTime / audio.duration) * 1000)) : '0';
  };
  audio.onerror = () => { if (els) els.now.textContent = '当前音乐无法播放'; };
}

/** 启动器启动时只恢复明确设为「默认」的音乐；没有设置默认就保持安静。 */
export async function resumeMusicOnStartup() {
  if (!audio.paused && audio.src) return;
  const def = defaultMusicUrl();
  if (!def) return;
  await loadLibrary();
  if (!playlist.length) return;
  const found = playlist.findIndex((t) => t.url === def);
  if (found < 0) return;
  index = found;
  loadLyricsFor(playlist[index]);
  if (floatingEnabled) setFloatingEnabled(true);
  audio.src = playlist[index].url;
  try {
    await audio.play();
    setButtonState();
  } catch { /* 系统禁止自动播放时保持暂停 */ }
}
