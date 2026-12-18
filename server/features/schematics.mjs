/** Local schematic preview: Sponge/WorldEdit .schematic/.schem and Litematica .litematic. Read-only. */
import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { promisify } from 'node:util';
import { instanceGameDir } from '../core/paths.mjs';
import { store } from '../core/store.mjs';

const gunzip = promisify(zlib.gunzip);

class Reader {
  constructor(buf) { this.b = buf; this.o = 0; }
  u8() { return this.b.readUInt8(this.o++); }
  i8() { return this.b.readInt8(this.o++); }
  i16() { const v = this.b.readInt16BE(this.o); this.o += 2; return v; }
  u16() { const v = this.b.readUInt16BE(this.o); this.o += 2; return v; }
  i32() { const v = this.b.readInt32BE(this.o); this.o += 4; return v; }
  i64() { const v = this.b.readBigInt64BE(this.o); this.o += 8; return v; }
  f32() { const v = this.b.readFloatBE(this.o); this.o += 4; return v; }
  f64() { const v = this.b.readDoubleBE(this.o); this.o += 8; return v; }
  str() { const n = this.u16(); const s = this.b.toString('utf8', this.o, this.o + n); this.o += n; return s; }
  payload(t) {
    switch (t) {
      case 1: return this.i8();
      case 2: return this.i16();
      case 3: return this.i32();
      case 4: return this.i64();
      case 5: return this.f32();
      case 6: return this.f64();
      case 7: { const n = this.i32(); const b = this.b.subarray(this.o, this.o + n); this.o += n; return b; }
      case 8: return this.str();
      case 9: { const et = this.u8(); const n = this.i32(); const a = []; for (let i = 0; i < n; i++) a.push(this.payload(et)); return a; }
      case 10: { const o = {}; for (;;) { const id = this.u8(); if (!id) break; const k = this.str(); o[k] = this.payload(id); } return o; }
      case 11: { const n = this.i32(); const a = []; for (let i = 0; i < n; i++) a.push(this.i32()); return a; }
      case 12: { const n = this.i32(); const a = []; for (let i = 0; i < n; i++) a.push(this.i64()); return a; }
      default: throw new Error('Unknown NBT tag ' + t);
    }
  }
}

async function readNbt(file) {
  let raw = await fs.readFile(file);
  if (raw[0] === 0x1f && raw[1] === 0x8b) raw = await gunzip(raw);
  const r = new Reader(raw);
  r.u8(); r.str();
  return r.payload(10);
}

const KNOWN = {
  stone: '#85898f', cobblestone: '#74787d', deepslate: '#45474d', dirt: '#8a6a46', grass_block: '#5f9f45',
  sand: '#d9c98b', gravel: '#9a968f', oak_planks: '#b6915a', spruce_planks: '#7b5b3b', birch_planks: '#d0bd8b',
  oak_log: '#6d5637', water: '#3c7fd0', lava: '#e96a1a', glass: '#c9e8f0', oak_leaves: '#4d8f3b',
  snow: '#f0f5fb', sandstone: '#d7c590', brick: '#9c5546', stone_bricks: '#7b7f83', iron_block: '#d8dce0',
  gold_block: '#f1c53b', diamond_block: '#59d9d0', emerald_block: '#39c36b', obsidian: '#221d2e',
  netherrack: '#7e3a3a', quartz_block: '#e8e3d7', white_wool: '#f1f1ef', grass: '#5f9f45',
};

function isAir(name) {
  const n = String(name || '').split(':').pop().toLowerCase();
  return n === 'air' || n === 'cave_air' || n === 'void_air';
}

function colorFor(name) {
  const n = String(name || '').split(':').pop().toLowerCase();
  if (isAir(n)) return '';
  if (KNOWN[n]) return KNOWN[n];
  let h = 0;
  for (let i = 0; i < n.length; i++) h = (h * 31 + n.charCodeAt(i)) >>> 0;
  const hue = h % 360;
  const sat = 36 + (h >> 9) % 26;
  const light = 42 + (h >> 17) % 20;
  const c = (1 - Math.abs(2 * light / 100 - 1)) * sat / 100;
  const x = c * (1 - Math.abs((hue / 60) % 2 - 1));
  const m = light / 100 - c / 2;
  const [r, g, b] = hue < 60 ? [c, x, 0] : hue < 120 ? [x, c, 0] : hue < 180 ? [0, c, x] : hue < 240 ? [0, x, c] : hue < 300 ? [x, 0, c] : [c, 0, x];
  const hx = (v) => Math.round((v + m) * 255).toString(16).padStart(2, '0');
  return `#${hx(r)}${hx(g)}${hx(b)}`;
}

function paletteNames(palette) {
  const a = [];
  if (Array.isArray(palette)) palette.forEach((n, i) => { a[i] = n; });
  else if (palette && typeof palette === 'object') for (const [name, id] of Object.entries(palette)) a[Number(id)] = name;
  return a;
}

function finish(entries, title, format) {
  const palette = [], map = new Map(), counts = new Map(), flat = [];
  let maxX = 0, maxY = 0, maxZ = 0;
  for (const e of entries) {
    const color = colorFor(e.name);
    if (!color) continue;
    counts.set(e.name, (counts.get(e.name) || 0) + 1);
    let pi = map.get(color);
    if (pi === undefined) { pi = palette.length; palette.push(color); map.set(color, pi); }
    flat.push(e.x, e.y, e.z, pi);
    maxX = Math.max(maxX, e.x); maxY = Math.max(maxY, e.y); maxZ = Math.max(maxZ, e.z);
  }
  const legend = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([name, count]) => ({ name, count, color: colorFor(name) }));
  return {
    title, format, size: { x: maxX + 1, y: maxY + 1, z: maxZ + 1 },
    palette, blocks: flat, legend, blockCount: flat.length / 4,
  };
}

function parseSchematic(root, title, format) {
  const w = Number(root.Width ?? root.width ?? 0);
  const h = Number(root.Height ?? root.height ?? 0);
  const l = Number(root.Length ?? root.length ?? 0);
  const palette = root.Palette || root.palette;
  const data = root.BlockData || root.blockData;
  if (!w || !h || !l || !palette || !data) throw new Error('Unsupported schematic: missing Width/Height/Length/Palette/BlockData');
  const byId = paletteNames(palette);
  const total = w * h * l;
  let step = 1;
  if (total > 80000) step = Math.ceil(Math.cbrt(total / 80000));
  const ids = [];
  let p = 0;
  for (let i = 0; i < total && p < data.length; i++) {
    let value = 0, shift = 0;
    for (;;) {
      const b = data[p++];
      if (b === undefined) break;
      value |= (b & 0x7f) << shift;
      if (!(b & 0x80)) break;
      shift += 7;
      if (shift > 28) break;
    }
    ids.push(value);
  }
  const entries = [];
  for (let y = 0; y < h; y += step) for (let z = 0; z < l; z += step) for (let x = 0; x < w; x += step) {
    const name = byId[ids[(y * l + z) * w + x]];
    if (name && !isAir(name)) entries.push({ x, y, z, name });
  }
  return finish(entries, title, format);
}

function parseLitematic(root, title) {
  const regions = root.Regions || root.regions;
  if (!regions || typeof regions !== 'object') throw new Error('Unsupported Litematica: missing Regions');
  const list = Object.values(regions);
  let volume = 0, minX = Infinity, minZ = Infinity;
  for (const reg of list) {
    const s = reg.Size || reg.size || {}, pos = reg.Position || reg.position || {};
    volume += Math.max(0, Number(s.x || 0)) * Math.max(0, Number(s.y || 0)) * Math.max(0, Number(s.z || 0));
    minX = Math.min(minX, Number(pos.x || 0)); minZ = Math.min(minZ, Number(pos.z || 0));
  }
  if (!Number.isFinite(minX)) minX = 0;
  if (!Number.isFinite(minZ)) minZ = 0;
  const sample = volume > 250000 ? Math.ceil(Math.cbrt(volume / 80000)) : 1;
  const entries = [];
  for (const reg of list) {
    const s = reg.Size || reg.size || {}, pos = reg.Position || reg.position || {};
    const sx = Number(s.x || 0), sy = Number(s.y || 0), sz = Number(s.z || 0);
    if (!sx || !sy || !sz) continue;
    const byId = paletteNames(reg.Palette || reg.palette);
    const longs = reg.BlockStates || reg.blockStates;
    if (!longs || !byId.length) continue;
    const bits = Math.max(2, Math.ceil(Math.log2(Math.max(2, byId.length))));
    const mask = (1n << BigInt(bits)) - 1n;
    const ox = Number(pos.x || 0) - minX, oy = Number(pos.y || 0), oz = Number(pos.z || 0) - minZ;
    const total = sx * sy * sz;
    const stride = Math.max(1, Math.ceil(Math.cbrt(Math.max(1, total) / 40000)) * sample);
    for (let y = 0; y < sy; y += stride) for (let z = 0; z < sz; z += stride) for (let x = 0; x < sx; x += stride) {
      const i = (y * sz + z) * sx + x;
      const bit = BigInt(i) * BigInt(bits);
      const li = Number(bit >> 6n), off = Number(bit & 63n);
      if (li >= longs.length) continue;
      let v = (BigInt.asUintN(64, longs[li]) >> BigInt(off)) & mask;
      if (off + bits > 64 && li + 1 < longs.length) v |= (BigInt.asUintN(64, longs[li + 1]) << BigInt(64 - off)) & mask;
      const name = byId[Number(v)];
      if (name && !isAir(name)) entries.push({ x: ox + x, y: oy + y, z: oz + z, name });
    }
  }
  return finish(entries, title, '.litematic');
}

const cache = new Map();
export { parseSchematic, parseLitematic, readNbt, colorFor };

export function register(router) {
  const instOf = (ctx) => {
    if (ctx?.instance) return ctx.instance;
    try { return store.instances.find((i) => i.id === ctx?.params?.instanceId) || null; } catch { return null; }
  };
  router.get('/api/instances/:instanceId/schematics', async (req, res, ctx) => {
    const inst = instOf(ctx);
    if (!inst) throw new Error('Instance not found');
    const dir = path.join(instanceGameDir(inst.id), 'schematics');
    const items = [];
    try {
      for (const name of await fs.readdir(dir)) {
        if (!/\.(litematic|schematic|schem)$/i.test(name)) continue;
        try { const st = await fs.stat(path.join(dir, name)); items.push({ name, size: st.size, mtime: st.mtimeMs, format: path.extname(name).toLowerCase() }); } catch { /* ignore */ }
      }
    } catch { /* no folder */ }
    items.sort((a, b) => b.mtime - a.mtime);
    return { items };
  });
  router.get('/api/instances/:instanceId/schematics/preview', async (req, res, ctx) => {
    const inst = instOf(ctx);
    if (!inst) throw new Error('Instance not found');
    const name = path.basename(String(ctx.query?.name || ''));
    if (!/\.(litematic|schematic|schem)$/i.test(name)) throw new Error('Invalid schematic filename');
    const file = path.join(instanceGameDir(inst.id), 'schematics', name);
    const st = await fs.stat(file).catch(() => null);
    if (!st) throw new Error('Schematic not found');
    const key = file + ':' + st.mtimeMs;
    if (cache.has(key)) return cache.get(key);
    const root = await readNbt(file);
    const ext = path.extname(name).toLowerCase();
    const out = ext === '.litematic' ? parseLitematic(root, name) : parseSchematic(root, name, ext);
    out.file = name;
    if (cache.size > 8) cache.clear();
    cache.set(key, out);
    return out;
  });
}
