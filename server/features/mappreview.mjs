/**
 * 真实存档地形预览：从 region/*.mca 读取区块，提取每个 x,z 列最高非空气方块，
 * 生成 2D 地图 / 3D 浮雕需要的颜色与高度数据。只读，不修改存档。
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { promisify } from 'node:util';
import { colorFor } from './schematics.mjs';

const gunzip = promisify(zlib.gunzip);
const inflate = promisify(zlib.inflate);

class R {
  constructor(b) { this.b = b; this.o = 0; }
  u8() { return this.b.readUInt8(this.o++); }
  i8() { const v = this.b.readInt8(this.o); this.o += 1; return v; }
  i16() { const v = this.b.readInt16BE(this.o); this.o += 2; return v; }
  u16() { const v = this.b.readUInt16BE(this.o); this.o += 2; return v; }
  i32() { const v = this.b.readInt32BE(this.o); this.o += 4; return v; }
  i64() { const v = this.b.readBigInt64BE(this.o); this.o += 8; return v; }
  f32() { const v = this.b.readFloatBE(this.o); this.o += 4; return v; }
  f64() { const v = this.b.readDoubleBE(this.o); this.o += 8; return v; }
  str() { const n = this.u16(); const s = this.b.toString('utf8', this.o, this.o + n); this.o += n; return s; }
  tag(t) {
    switch (t) {
      case 0: return null;
      case 1: return this.i8();
      case 2: return this.i16();
      case 3: return this.i32();
      case 4: return this.i64();
      case 5: return this.f32();
      case 6: return this.f64();
      case 7: { const n = this.i32(); const b = this.b.subarray(this.o, this.o + n); this.o += n; return b; }
      case 8: return this.str();
      case 9: { const et = this.u8(); const n = this.i32(); const a = []; for (let i = 0; i < n; i++) a.push(this.tag(et)); return a; }
      case 10: { const o = {}; for (;;) { const id = this.u8(); if (!id) break; const k = this.str(); o[k] = this.tag(id); } return o; }
      case 11: { const n = this.i32(); const a = []; for (let i = 0; i < n; i++) a.push(this.i32()); return a; }
      case 12: { const n = this.i32(); const a = []; for (let i = 0; i < n; i++) a.push(this.i64()); return a; }
      default: throw new Error('Unsupported NBT tag ' + t);
    }
  }
}

function parseChunkNbt(buf) {
  const r = new R(buf);
  r.u8();
  r.str();
  return r.tag(10);
}

function baseName(name) {
  return String(name || '').split(':').pop().toLowerCase();
}

function isAir(name) {
  const n = baseName(name);
  return n === 'air' || n === 'cave_air' || n === 'void_air';
}

async function readRegion(file, filter = null) {
  const buf = await fs.readFile(file);
  const chunks = [];
  for (let i = 0; i < 1024; i++) {
    if (i * 4 + 4 > buf.length) break;
    const entry = buf.readUInt32BE(i * 4);
    if (entry === 0) continue;
    if (filter && !filter(i)) continue;
    const offset = (entry >>> 8) * 4096;
    if (offset + 5 > buf.length) continue;
    const len = buf.readUInt32BE(offset);
    if (offset + 4 + len > buf.length || len < 1) continue;
    const comp = buf.readUInt8(offset + 4);
    const raw = buf.subarray(offset + 5, offset + 4 + len);
    let data;
    try {
      if (comp === 1) data = await gunzip(raw);
      else if (comp === 2) data = await inflate(raw);
      else if (comp === 3) data = raw;
      else continue;
    } catch { continue; }
    try {
      const chunk = parseChunkNbt(data);
      if (chunk && typeof chunk === 'object') chunks.push({ index: i, chunk });
    } catch { /* 跳过损坏区块 */ }
  }
  return chunks;
}

function sectionY(sec) { return Number(sec?.Y ?? sec?.y ?? 0); }

// 1.12 及更早的 section 使用数字方块 ID（Blocks 字节数组），这里保留常见方块名用于着色。
const LEGACY = {
  1: 'stone', 2: 'grass_block', 3: 'dirt', 4: 'cobblestone', 5: 'oak_planks', 7: 'bedrock', 8: 'water', 9: 'water',
  12: 'sand', 13: 'gravel', 17: 'oak_log', 18: 'oak_leaves', 24: 'sandstone', 31: 'grass', 35: 'white_wool',
  45: 'brick', 79: 'ice', 80: 'snow', 81: 'cactus', 82: 'clay', 87: 'netherrack', 89: 'glowstone',
  98: 'stone_bricks', 155: 'quartz_block', 159: 'terracotta', 172: 'terracotta', 175: 'oak_leaves',
};

function topBlocks(chunk) {
  const root = chunk.Level || chunk;
  const sections = root.sections || root.Sections || [];
  if (!Array.isArray(sections)) return null;
  const tops = new Int16Array(256).fill(-999);
  const names = new Array(256).fill('');
  let left = 256;
  const ordered = sections.slice().sort((a, b) => sectionY(b) - sectionY(a));
  for (const sec of ordered) {
    if (left <= 0) break;
    const legacy = sec.Blocks || sec.blocks;
    if (Array.isArray(legacy) || ArrayBuffer.isView(legacy)) {
      const yBase = sectionY(sec) * 16;
      for (let y = 15; y >= 0; y--) {
        for (let z = 0; z < 16; z++) {
          for (let x = 0; x < 16; x++) {
            const col = z * 16 + x;
            if (tops[col] !== -999) continue;
            const id = Number(legacy[(y * 16 + z) * 16 + x]) & 0xff;
            if (!id) continue;
            tops[col] = yBase + y;
            names[col] = LEGACY[id] || `legacy_${id}`;
            left--;
          }
        }
      }
      continue;
    }
    const bs = sec.block_states || sec.blockStates || sec;
    const palette = bs.palette || sec.Palette || sec.palette || [];
    const data = bs.data || bs.Data || sec.BlockStates || sec.blockStates;
    if (!Array.isArray(palette) || !palette.length) continue;
    const palNames = palette.map((p) => {
      if (typeof p === 'string') return p;
      return String(p?.Name ?? p?.name ?? '');
    });
    if (palNames.every(isAir)) continue;
    const bits = Math.max(4, Math.ceil(Math.log2(Math.max(2, palNames.length))));
    const mask = (1n << BigInt(bits)) - 1n;
    const yBase = sectionY(sec) * 16;
    const get = (x, y, z) => {
      if (!data || !data.length) return palNames[0] || '';
      const i = (y * 16 + z) * 16 + x;
      const bit = BigInt(i) * BigInt(bits);
      const li = Number(bit >> 6n);
      const off = Number(bit & 63n);
      if (li >= data.length) return '';
      let v = (BigInt.asUintN(64, BigInt(data[li])) >> BigInt(off)) & mask;
      if (off + bits > 64 && li + 1 < data.length) {
        v |= (BigInt.asUintN(64, BigInt(data[li + 1])) << BigInt(64 - off)) & mask;
      }
      return palNames[Number(v)] || '';
    };
    for (let y = 15; y >= 0; y--) {
      for (let z = 0; z < 16; z++) {
        for (let x = 0; x < 16; x++) {
          const col = z * 16 + x;
          if (tops[col] !== -999) continue;
          const nm = get(x, y, z);
          if (!nm || isAir(nm)) continue;
          tops[col] = yBase + y;
          names[col] = nm;
          left--;
        }
      }
    }
  }
  return { tops, names };
}

/**
 * @param {string} saveDir 世界目录 (包含 region / DIM-1 / DIM1)
 * @param {'overworld'|'nether'|'end'} dimension
 */
export async function buildWorldTerrain(saveDir, dimension = 'overworld') {
  const rel = dimension === 'nether' ? 'DIM-1/region' : dimension === 'end' ? 'DIM1/region' : 'region';
  const dir = path.join(saveDir, rel);
  let files = [];
  try { files = (await fs.readdir(dir)).filter((n) => /^r\.-?\d+\.-?\d+\.mca$/i.test(n)); } catch { return null; }
  if (!files.length) return null;

  // 选区块覆盖最完整的 region；预览窗口取该 region 内区块坐标的平均位置附近 8×8 区块。
  let best = null;
  for (const f of files) {
    const m = /^r\.(-?\d+)\.(-?\d+)\.mca$/i.exec(f);
    if (!m) continue;
    const rx = Number(m[1]), rz = Number(m[2]);
    let buf;
    try { buf = await fs.readFile(path.join(dir, f)); } catch { continue; }
    const coords = [];
    for (let i = 0; i < 1024; i++) {
      if (i * 4 + 4 > buf.length) break;
      if (buf.readUInt32BE(i * 4) === 0) continue;
      coords.push([rx * 32 + (i & 31), rz * 32 + Math.floor(i / 32)]);
    }
    if (coords.length && (!best || coords.length > best.coords.length)) best = { f, rx, rz, coords };
  }
  if (!best) return null;
  const avgX = best.coords.reduce((s, c) => s + c[0], 0) / best.coords.length;
  const avgZ = best.coords.reduce((s, c) => s + c[1], 0) / best.coords.length;
  const cx0 = Math.round(avgX) - 3;
  const cz0 = Math.round(avgZ) - 3;
  const SIZE = 8; // 8 × 8 chunks = 128 × 128 blocks
  const W = SIZE * 16, H = SIZE * 16;
  const heights = new Int16Array(W * H).fill(-999);
  const colorIds = new Uint8Array(W * H);
  const palette = [];
  const colorMap = new Map();
  const counts = new Map();
  let loadedChunks = 0;
  let minY = Infinity;

  const chunks = await readRegion(path.join(dir, best.f), (i) => {
    const gx = best.rx * 32 + (i & 31), gz = best.rz * 32 + Math.floor(i / 32);
    return gx >= cx0 && gx < cx0 + SIZE && gz >= cz0 && gz < cz0 + SIZE;
  });
  for (const { index, chunk } of chunks) {
    const lx = index & 31, lz = Math.floor(index / 32);
    const gx = best.rx * 32 + lx, gz = best.rz * 32 + lz;
    if (gx < cx0 || gx >= cx0 + SIZE || gz < cz0 || gz >= cz0 + SIZE) continue;
    const top = topBlocks(chunk);
    if (!top) continue;
    loadedChunks++;
    for (let z = 0; z < 16; z++) {
      for (let x = 0; x < 16; x++) {
        const col = z * 16 + x;
        const h = top.tops[col];
        if (h === -999) continue;
        const nm = top.names[col];
        const hex = colorFor(nm);
        if (!hex) continue;
        let pi = colorMap.get(hex);
        if (pi === undefined) { pi = palette.length; palette.push(hex); colorMap.set(hex, pi); }
        const gxx = (gx - cx0) * 16 + x;
        const gzz = (gz - cz0) * 16 + z;
        heights[gzz * W + gxx] = h;
        colorIds[gzz * W + gxx] = pi;
        counts.set(nm, (counts.get(nm) || 0) + 1);
        if (h < minY) minY = h;
      }
    }
  }
  if (loadedChunks === 0 || !Number.isFinite(minY)) return null;
  const legend = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([name, count]) => ({
    name: name.split(':').pop(), count, color: colorFor(name),
  }));
  return {
    dimension,
    width: W, height: H,
    originX: cx0 * 16, originZ: cz0 * 16,
    baseY: minY,
    heights: Array.from(heights),
    colors: Array.from(colorIds),
    palette,
    legend,
    chunks: loadedChunks,
    sourceChunks: best.coords.length,
  };
}

export { readRegion, topBlocks, parseChunkNbt };
