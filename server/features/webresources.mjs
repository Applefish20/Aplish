/**
 * 第三方资源站内容聚合。
 * 仅读取站点公开 WordPress REST API 的搜索结果；不绕过登录、验证码或付费墙。
 */
const CACHE_TTL = 10 * 60 * 1000;
const cache = new Map();

const WP_SOURCES = {
  resourcepack: { base: 'https://resourcepack.net', name: 'ResourcePack.net' },
  shadersmods: { base: 'https://shadersmods.com', name: 'ShadersMods' },
  mczw: { base: 'https://www.minecraftzw.com', name: '我的世界中文站' },
};

const EXTERNAL = {
  minecraftmaps: { url: 'https://www.minecraftmaps.com/?s=', name: 'Minecraft Maps' },
  planet: { url: 'https://www.planetminecraft.com/projects/?keywords=', name: 'Planet Minecraft' },
  curseforge: { url: 'https://www.curseforge.com/minecraft/search?search=', name: 'CurseForge' },
};

const PIXELMAP_BASE = 'https://goto.pixelmap.cc';
const MCIMG_BASE = 'https://www.mcimg.com';
const CONTENT_EXT = /\.(zip|mcworld|litematic|schematic|schem|7z|rar)(?:[?#]|$)/i;
const PROJECTION_EXT = /\.(litematic|schematic|schem)(?:[?#]|$)/i;

function downloadKind(url) {
  const value = String(url || '').trim();
  if (!CONTENT_EXT.test(value)) return '';
  if (PROJECTION_EXT.test(value)) return 'schematic';
  return /\.(zip|mcworld)(?:[?#]|$)/i.test(value) ? 'map' : '';
}

function absolute(url, base) {
  const value = String(url || '').trim();
  if (!value) return '';
  if (/^https?:\/\//i.test(value)) return value;
  return base + (value.startsWith('/') ? '' : '/') + value;
}

function contentText(html) {
  return strip(String(html || '')
    .replace(/<div[^>]*class="re-file"[\s\S]*?<\/div>/gi, ' ')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, ' ')
    .replace(/<img[^>]*>/gi, ' '))
    .replace(/正视图预览图|侧视图预览图|俯视图预览图/g, '');
}

function decodeHtml(value) {
  return String(value || '')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>');
}

async function fetchJson(url, referer) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36',
        Accept: 'application/json',
        'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
        Referer: referer,
      },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

export async function searchPixelMap(q, page) {
  const limit = 12;
  const params = new URLSearchParams({
    page: String(Math.max(1, page)),
    limit: String(limit),
    resource_center: 'true',
    sort: 'trend',
  });
  if (q) params.set('search', q);
  const key = `pixelmap|${q}|${page}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL) return hit.data;
  try {
    const data = await fetchJson(`${PIXELMAP_BASE}/api/maps?${params}`, `${PIXELMAP_BASE}/maps`);
    const rawItems = Array.isArray(data?.items) ? data.items : [];
    const items = rawItems.map((p) => {
      const dl = absolute(p.download_url, PIXELMAP_BASE);
      const kind = dl && p.allow_download ? downloadKind(dl) : '';
      const slug = p.custom_slug || p.post_slug || p.id;
      const allCategories = (Array.isArray(p.categories) ? p.categories : []).map((c) => c?.name).filter(Boolean);
      if (allCategories.length && allCategories.every((name) => name === '其他')) return null;
      const categories = allCategories.slice(0, 2);
      const versions = (Array.isArray(p.versions) ? p.versions : []).map((v) => v?.id).filter(Boolean).slice(0, 2);
      const downloadNote = kind ? '' : (!p.allow_download ? '作者未开放下载' : (dl ? '该文件格式暂不支持自动安装' : '没有可下载的文件'));
      let cover = p.cover_image_url || '';
      if (!cover) {
        const markdownImage = String(p.content_md || '').match(/!\[[^\]]*\]\(([^)\s]+)/);
        if (markdownImage) cover = markdownImage[1];
      }
      return {
        id: p.id,
        title: String(p.title || '').trim(),
        url: `${PIXELMAP_BASE}/maps/${encodeURIComponent(slug)}`,
        image: absolute(cover, PIXELMAP_BASE),
        excerpt: String(p.summary || strip(p.content_md) || '').slice(0, 220),
        author: p.author?.display_name || p.author?.username || '',
        date: p.publish_date || p.created_at || '',
        meta: [...categories, ...versions],
        platform: '像素茶艺',
        downloadNote,
        downloads: kind ? [{ url: dl, label: kind === 'schematic' ? '下载投影' : '下载地图', direct: true, kind }] : [],
      };
    }).filter((x) => x && x.title && x.url);
    const total = Number(data?.total) || items.length;
    const result = {
      source: 'pixelmap', name: '像素茶艺地图站', items, total, page: Math.max(1, page), limit,
      hasMore: total ? page * limit < total : rawItems.length >= limit, external: false,
    };
    cache.set(key, { at: Date.now(), data: result });
    return result;
  } catch (e) {
    return { source: 'pixelmap', name: '像素茶艺地图站', items: [], total: 0, page: Math.max(1, page), limit, hasMore: false, error: e.name === 'AbortError' ? '请求超时' : e.message, external: false };
  }
}

function parseMcimgDownloads(html) {
  const out = [];
  const seen = new Set();
  for (const tag of String(html || '').matchAll(/<div[^>]*class="re-file"[^>]*>/gi)) {
    const raw = tag[0];
    const nameMatch = raw.match(/data-name="([^"]*)"/i);
    const urlMatch = raw.match(/data-url="([^"]*)"/i);
    if (!nameMatch || !urlMatch) continue;
    const name = decodeHtml(nameMatch[1]);
    const pathValue = decodeHtml(urlMatch[1]);
    if (!pathValue || seen.has(pathValue)) continue;
    const kind = downloadKind(pathValue);
    if (!kind) continue;
    seen.add(pathValue);
    out.push({
      url: absolute(pathValue, MCIMG_BASE),
      label: name.slice(0, 80) || (kind === 'schematic' ? '下载投影' : '下载地图'),
      direct: true,
      kind,
    });
    if (out.length >= 4) break;
  }
  return out;
}

export async function searchMcimg(q, page) {
  const limit = 12;
  const params = new URLSearchParams({ pageNum: String(Math.max(1, page)), pageSize: String(limit) });
  if (q) params.set('keyword', q);
  const key = `mcimg|${q}|${page}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL) return hit.data;
  try {
    const data = await fetchJson(`${MCIMG_BASE}/shimu/api/forum/post/list?${params}`, `${MCIMG_BASE}/`);
    const rows = Array.isArray(data?.rows) ? data.rows : [];
    const items = rows.map((p) => {
      const images = String(p.images || '').split(',').map((x) => x.trim()).filter(Boolean);
      let cover = p.cover || images[0] || '';
      if (!cover) {
        const contentImage = String(p.content || '').match(/<img[^>]+src="([^"]+)"/i);
        if (contentImage) cover = decodeHtml(contentImage[1]);
      }
      const downloads = parseMcimgDownloads(p.content);
      return {
        id: p.postId,
        title: String(p.title || '').trim(),
        url: `${MCIMG_BASE}/post/${p.postId}`,
        image: absolute(cover, MCIMG_BASE),
        excerpt: contentText(p.content).slice(0, 220),
        author: p.authorName || p.createBy || '',
        date: p.createTime || '',
        meta: [p.categoryName].filter(Boolean),
        platform: '拾木空间',
        downloadNote: downloads.length ? '' : '该帖没有投影文件',
        downloads,
      };
    }).filter((x) => x.title && x.url);
    const total = Number(data?.total) || items.length;
    const result = {
      source: 'mcimg', name: '拾木空间 MCIMG', items, total, page: Math.max(1, page), limit,
      hasMore: total ? page * limit < total : rows.length >= limit, external: false,
    };
    cache.set(key, { at: Date.now(), data: result });
    return result;
  } catch (e) {
    return { source: 'mcimg', name: '拾木空间 MCIMG', items: [], total: 0, page: Math.max(1, page), limit, hasMore: false, error: e.name === 'AbortError' ? '请求超时' : e.message, external: false };
  }
}

function strip(html) {
  return String(html || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, ' ')
    .trim();
}

function extractDownloads(html) {
  const out = [];
  const seen = new Set();
  for (const m of String(html || '').matchAll(/<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)) {
    const url = String(m[1] || '').replace(/&amp;/g, '&');
    if (!/^https?:\/\//i.test(url)) continue;
    if (seen.has(url)) continue;
    const label = strip(m[2]) || '下载';
    const low = url.toLowerCase();
    if (!/\.(zip|mcworld|litematic|schematic|7z|rar)(\?|#|$)/i.test(low) && !/mediafire|mega\.nz|curseforge|modrinth|download/i.test(low)) continue;
    if (/\/(wp-content|feed|comment|category|tag)\//i.test(low)) continue;
    seen.add(url);
    out.push({ url, label: label.slice(0, 60), direct: /\.(zip|mcworld|litematic|schematic|7z|rar)(\?|#|$)/i.test(low) });
    if (out.length >= 5) break;
  }
  return out;
}

async function searchWp(source, q, page) {
  const cfg = WP_SOURCES[source];
  if (!cfg) return null;
  const url = `${cfg.base}/wp-json/wp/v2/posts?search=${encodeURIComponent(q)}&per_page=12&page=${Math.max(1, page)}&_embed=1&_fields=id,date,link,title,excerpt,content,_embedded`;
  const key = `${source}|${q}|${page}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL) return hit.data;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36',
        Accept: 'application/json',
        'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
      },
    });
    if (!res.ok) return { source, name: cfg.name, items: [], total: 0, error: `HTTP ${res.status}`, external: false };
    const arr = await res.json();
    const items = (Array.isArray(arr) ? arr : []).map((p) => {
      const media = p._embedded?.['wp:featuredmedia']?.[0];
      const content = p.content?.rendered || '';
      return {
        id: p.id,
        title: strip(p.title?.rendered),
        url: p.link,
        image: media?.media_details?.sizes?.medium?.source_url || media?.source_url || '',
        excerpt: strip(p.excerpt?.rendered).slice(0, 220),
        date: p.date,
        downloads: extractDownloads(content),
      };
    }).filter((x) => x.title && x.url);
    const data = { source, name: cfg.name, items, total: Number(res.headers.get('x-wp-total')) || items.length, external: false };
    cache.set(key, { at: Date.now(), data });
    return data;
  } catch (e) {
    return { source, name: cfg.name, items: [], total: 0, error: e.name === 'AbortError' ? '请求超时' : e.message, external: false };
  } finally {
    clearTimeout(timer);
  }
}

export function register(router) {
  router.get('/api/webresources/search', async (req, res, ctx) => {
    const source = String(ctx.query.source || '').trim();
    const q = String(ctx.query.q || ctx.query.query || '').trim();
    const page = Number(ctx.query.page) || 1;
    if (source === 'pixelmap') return searchPixelMap(q, page);
    if (source === 'mcimg') return searchMcimg(q, page);
    if (WP_SOURCES[source]) {
      if (!q) return { source, name: WP_SOURCES[source].name, items: [], total: 0, external: false };
      return searchWp(source, q, page);
    }
    if (EXTERNAL[source]) {
      return {
        source, name: EXTERNAL[source].name, items: [], total: 0, external: true,
        externalUrl: EXTERNAL[source].url + encodeURIComponent(q), error: '该站点没有公开搜索 API，已提供外部搜索入口。',
      };
    }
    throw new Error('未知资源站');
  });
}
