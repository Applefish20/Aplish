/**
 * 联机模组同步：
 *  1. 通过陶瓦直连地址查询房主服务器的 Server List Ping，读取 Forge / NeoForge 模组列表；
 *  2. 为加入方创建一个独立的联机实例，并下载房主模组；
 *  3. 检查已安装模组的 Modrinth 更新，供 Mod 管理页使用。
 *
 * 只支持能公开模组列表的 Forge / NeoForge 房主；Fabric/原版没有标准模组列表。
 */
import fsp from 'node:fs/promises';
import path from 'node:path';
import { store } from '../core/store.mjs';
import { instanceGameDir } from '../core/paths.mjs';
import { ensureDir, uid, safeFileName } from '../core/util.mjs';
import { installVersion, installLoader, loaderInfoOf } from '../core/versions.mjs';
import { downloadFile } from '../core/downloader.mjs';
import { bus } from '../core/events.mjs';
import { search, versions, project } from './modrinth.mjs';
import { readModMeta } from './installed.mjs';
import { pingServer, isLoopbackAddress } from './serverping.mjs';

const BUILTIN_MODS = new Set(['minecraft', 'forge', 'neoforge', 'fml', 'fml2', 'fml3', 'mcp', 'fabricloader', 'quilt_loader']);

function normalizeVersion(value) {
  return String(value || '').trim().toLowerCase().replace(/^v/, '');
}

function versionMatches(hostVersion, candidate) {
  const host = normalizeVersion(hostVersion);
  if (!host) return false;
  const cur = normalizeVersion(candidate);
  if (!cur) return false;
  return cur === host || cur.startsWith(host + '-') || cur.startsWith(host + '+')
    || host.startsWith(cur + '-') || host.startsWith(cur + '+');
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.max(1, Math.min(limit, items.length || 1)) }, async () => {
    while (cursor < items.length) {
      const index = cursor++;
      out[index] = await fn(items[index], index);
    }
  });
  await Promise.all(workers);
  return out;
}

/** 按 modId 精确找 Modrinth 项目；找不到就返回 null，避免下错模组。 */
async function findProject(modId) {
  const id = String(modId || '').trim();
  if (!id) return null;
  try {
    const p = await project(id);
    if (p && p.project_type === 'mod') return p;
  } catch { /* 继续搜索 */ }
  const result = await search({ query: id, type: 'mod', limit: 10 });
  const hits = Array.isArray(result?.hits) ? result.hits : [];
  const exact = hits.find((h) => String(h.slug || '').toLowerCase() === id.toLowerCase())
    || hits.find((h) => String(h.title || '').toLowerCase() === id.toLowerCase());
  return exact || null;
}

/**
 * 把房主的一个 modId + 版本解析到 Modrinth 文件。
 * exact=false 表示只找到兼容版本，版本号与房主不同。
 */
export async function resolveHostMod(mod, { gameVersion, loader, signal }) {
  if (signal?.aborted) throw new Error('已取消');
  const id = String(mod?.id || '').trim();
  if (!id || BUILTIN_MODS.has(id.toLowerCase())) return { id, skipped: true, reason: '内置组件' };
  let proj = null;
  try { proj = await findProject(id); } catch (e) { return { id, ok: false, reason: e.message }; }
  if (!proj) return { id, ok: false, reason: 'Modrinth 没有找到同名项目' };
  let list = await versions(proj.id, { gameVersion, loader }).catch(() => []);
  if (!list.length) list = await versions(proj.id, { gameVersion, loader: '' }).catch(() => []);
  if (!list.length) return { id, ok: false, reason: `没有适用于 ${gameVersion}${loader ? ' / ' + loader : ''} 的版本` };
  const exact = list.find((v) => versionMatches(mod.version, v.version_number));
  if (!exact) {
    const latest = list[0]?.version_number || list[0]?.id || '';
    return { id, ok: false, reason: `没有找到房主版本 ${mod.version || '未知'}${latest ? `（最新兼容版本 ${latest}）` : ''}` };
  }
  const chosen = exact;
  const file = (chosen.files || []).find((f) => f.primary) || (chosen.files || [])[0];
  if (!file || !file.url) return { id, ok: false, reason: '版本没有可下载文件' };
  if (file.env && file.env.client === 'unsupported') return { id, ok: false, reason: '该文件不支持客户端' };
  return {
    id,
    ok: true,
    title: proj.title || id,
    projectId: proj.id,
    hostVersion: mod.version,
    version: chosen.version_number || chosen.id,
    versionId: chosen.id,
    filename: safeFileName(file.filename, `${id}-${chosen.version_number || chosen.id}.jar`),
    url: file.url,
    size: Number(file.size) || 0,
    sha1: file.hashes?.sha1 || null,
    exact: !!exact,
  };
}

export async function inspectHost(address) {
  if (!isLoopbackAddress(address)) throw new Error('只能查询本机陶瓦直连地址');
  const info = await pingServer(address);
  return {
    address,
    gameVersion: info.gameVersion,
    loaderType: info.loaderType,
    loaderVersion: info.loaderVersion,
    mods: info.mods,
    truncated: info.truncated,
    supported: info.loaderType === 'forge' || info.loaderType === 'neoforge',
    player: info.json?.players?.sample?.[0]?.name || '',
    versionName: info.json?.version?.name || '',
  };
}

function uniqueInstanceName(base) {
  const used = new Set((store.instances || []).map((i) => i.name));
  let name = String(base || '联机实例').slice(0, 50);
  if (!used.has(name)) return name;
  for (let i = 2; i < 100; i++) {
    const next = `${name} (${i})`.slice(0, 60);
    if (!used.has(next)) return next;
  }
  return `${name} ${Date.now()}`.slice(0, 60);
}

async function runSync(instanceId, host, taskId, controller) {
  const signal = controller.signal;
  const total = host.mods.length;
  const emit = (label, percent, extra = {}) => bus.progress({
    taskId, scope: 'modsync', label, percent,
    done: extra.done, total: extra.total, bytes: extra.bytes, totalBytes: extra.totalBytes,
    ...extra,
  });
  const manual = [];
  const failed = [];
  let installed = 0;
  try {
    emit(`准备 Minecraft ${host.gameVersion}`, 0.02);
    await installVersion(host.gameVersion, { taskId, signal });
    emit('安装 ' + (host.loaderType === 'neoforge' ? 'NeoForge' : 'Forge'), 0.12);
    const loaderVersionId = await installLoader(host.loaderType, host.gameVersion, host.loaderVersion || null, { taskId, signal });
    const loaderInfo = loaderVersionId ? loaderInfoOf(loaderVersionId) : null;
    store.updateInstance(instanceId, {
      loader: {
        type: host.loaderType,
        version: loaderInfo?.version || host.loaderVersion || null,
        versionId: loaderVersionId,
      },
    });
    const modsDir = path.join(instanceGameDir(instanceId), 'mods');
    await ensureDir(modsDir);
    let done = 0;
    await mapLimit(host.mods, 3, async (mod) => {
      if (signal.aborted) throw new Error('已取消');
      const r = await resolveHostMod(mod, { gameVersion: host.gameVersion, loader: host.loaderType, signal });
      if (!r.ok) {
        if (!r.skipped) {
          manual.push(`${r.id}${mod.version ? '@' + mod.version : ''}：${r.reason}`);
        }
      } else {
        try {
          const dest = path.join(modsDir, r.filename);
          await downloadFile(r.url, dest, {
            sha1: r.sha1, size: r.size, source: 'official', retries: 2, signal,
            onProgress: (p) => {
              const received = Number(p.received) || 0;
              emit(`下载 ${r.title}`, 0.2 + 0.7 * ((done + (p.total ? received / p.total : 0.5)) / Math.max(1, total)),
                { bytes: received, totalBytes: p.total });
            },
          });
          installed++;
        } catch (e) {
          if (signal.aborted) throw e;
          failed.push(`${r.title}：${e.message}`);
        }
      }
      done++;
      emit(`房主模组 ${done}/${total}`, 0.2 + 0.7 * (done / Math.max(1, total)), { done, total });
    });
    if (signal.aborted) throw new Error('已取消');
    const lines = [
      `联机同步：房主 ${host.loaderType} ${host.loaderVersion || ''} / Minecraft ${host.gameVersion}`,
      `模组 ${total} 个：已安装 ${installed}，需手动 ${manual.length}，失败 ${failed.length}`,
      ...manual.slice(0, 12).map((x) => '需手动：' + x),
    ];
    store.updateInstance(instanceId, { installing: false, notes: lines.join('\n').slice(0, 1500) });
    emit('联机实例准备完成', 1, { done: total, total, finished: true, ok: true });
    bus.notify('success', '联机实例已准备完成', `已安装 ${installed} 个模组${manual.length ? `，${manual.length} 个需手动下载` : ''}`);
  } catch (e) {
    const aborted = signal.aborted;
    store.updateInstance(instanceId, {
      installing: false,
      notes: `联机同步${aborted ? '已取消' : '失败'}：${e.message}`.slice(0, 1500),
    });
    emit(aborted ? '已取消' : '联机同步失败', 1, { finished: true, ok: false, error: e.message });
    if (!aborted) bus.notify('error', '联机实例同步失败', e.message);
  } finally {
    if (typeof global.__MCL_UNREGISTER_TASK__ === 'function') global.__MCL_UNREGISTER_TASK__(taskId);
  }
}

export async function createSyncInstance({ address, name } = {}) {
  const host = await inspectHost(address);
  if (!host.supported) throw new Error('房主没有公开 Forge / NeoForge 模组列表（Fabric / 原版无法自动同步）');
  if (!host.gameVersion) throw new Error('无法识别房主的 Minecraft 版本');
  if (!host.mods.length) throw new Error('房主的模组列表为空');
  const finalName = uniqueInstanceName(name || `联机 · ${host.player || '房主'}`);
  const inst = store.addInstance({
    name: finalName,
    versionId: host.gameVersion,
    loader: { type: host.loaderType, version: host.loaderVersion || null },
    accountId: store.settings.lastAccountId || null,
    installing: true,
  });
  const taskId = uid('modsync_');
  const controller = new AbortController();
  if (typeof global.__MCL_REGISTER_TASK__ === 'function') global.__MCL_REGISTER_TASK__(taskId, controller);
  setImmediate(() => { runSync(inst.id, host, taskId, controller).catch(() => {}); });
  return { ok: true, instance: inst, host, taskId };
}

async function checkModUpdates(instanceId) {
  const inst = store.getInstance(instanceId);
  if (!inst) throw new Error('实例不存在');
  const dir = path.join(instanceGameDir(instanceId), 'mods');
  let names = [];
  try { names = await fsp.readdir(dir); } catch { names = []; }
  const jars = names.filter((n) => /\.jar(\.disabled)?$/i.test(n));
  const updates = [];
  const errors = [];
  await mapLimit(jars, 3, async (name) => {
    try {
      const result = await readModMeta(path.join(dir, name));
      const meta = result?.meta;
      if (!meta?.id && !meta?.name) return;
      const proj = await findProject(meta.id || meta.name);
      if (!proj) { errors.push(`${name}：Modrinth 没有找到对应项目`); return; }
      const list = await versions(proj.id, {
        gameVersion: inst.versionId || '',
        loader: inst.loader?.type || '',
      });
      const latest = list[0];
      if (!latest) { errors.push(`${name}：没有兼容版本`); return; }
      const current = normalizeVersion(meta.version);
      const next = normalizeVersion(latest.version_number);
      const latestFile = (latest.files || []).find((f) => f.primary) || (latest.files || [])[0];
      if (latestFile?.filename === name) return;
      if (current && (current === next || next.startsWith(current + '-') || current.startsWith(next + '-'))) return;
      updates.push({
        file: name,
        projectId: proj.id,
        title: proj.title || meta.name || name,
        current: meta.version || '',
        latest: latest.version_number || latest.id,
        versionId: latest.id,
        filename: (latest.files || []).find((f) => f.primary)?.filename || (latest.files || [])[0]?.filename || '',
      });
    } catch (e) {
      errors.push(`${name}：${e.message}`);
    }
  });
  return { updates, errors, checked: jars.length };
}

export function register(router) {
  router.get('/api/terracotta/host-mods', async (req, res, ctx) => {
    const address = String(ctx.query.address || '').trim();
    return inspectHost(address);
  });

  router.post('/api/terracotta/sync-instance', async (req, res, ctx) => {
    const body = await ctx.body().catch(() => ({}));
    return createSyncInstance({ address: body.address, name: body.name });
  });

  router.get('/api/instances/:instanceId/mod-updates', async (req, res, ctx) => {
    if (!ctx.instance) throw Object.assign(new Error('实例不存在'), { status: 404 });
    return checkModUpdates(ctx.instance.id);
  });
}
