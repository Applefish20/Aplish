/* 轻量 WebGL 体素预览：投影 2D/3D 与地图 3D 浮雕共用。无第三方依赖。 */

function hexRgb(hex) {
  const s = String(hex || '#888').replace('#', '');
  const n = parseInt(s.length === 3 ? s.split('').map((c) => c + c).join('') : s, 16);
  if (!Number.isFinite(n)) return [0.5, 0.55, 0.62];
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

const FACES = [
  { n: [0, 1, 0], v: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]] },
  { n: [0, -1, 0], v: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { n: [1, 0, 0], v: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]] },
  { n: [-1, 0, 0], v: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] },
  { n: [0, 0, 1], v: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
  { n: [0, 0, -1], v: [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]] },
];

function pushQuad(out, corners, normal, rgb) {
  const order = [0, 1, 2, 0, 2, 3];
  for (const i of order) {
    const p = corners[i];
    out.pos.push(p[0], p[1], p[2]);
    out.nor.push(normal[0], normal[1], normal[2]);
    out.col.push(rgb[0], rgb[1], rgb[2]);
  }
}

function toMesh(out, radius, meta = {}) {
  return {
    positions: new Float32Array(out.pos),
    normals: new Float32Array(out.nor),
    colors: new Float32Array(out.col),
    count: out.pos.length / 3,
    radius: Math.max(2, radius),
    ...meta,
  };
}

/** 投影：按方块坐标取表面方块，生成 exposed faces 的体素网格。 */
export function buildSchematicMesh(data, maxBlocks = 7200) {
  const size = data?.size || {};
  const sx = Math.max(1, Number(size.x) || 1);
  const sy = Math.max(1, Number(size.y) || 1);
  const sz = Math.max(1, Number(size.z) || 1);
  const blocks = data?.blocks || [];
  const total = Math.floor(blocks.length / 4);
  if (!total) return null;
  const stride = total > maxBlocks ? Math.max(1, Math.ceil(Math.cbrt(total / maxBlocks))) : 1;
  const sampled = [];
  const set = new Set();
  for (let i = 0; i < blocks.length; i += 4) {
    const x = blocks[i], y = blocks[i + 1], z = blocks[i + 2], pi = blocks[i + 3];
    if (stride > 1 && (x % stride || y % stride || z % stride)) continue;
    sampled.push([x, y, z, pi]);
    set.add(`${x},${y},${z}`);
  }
  if (!sampled.length) return null;
  const palette = (data.palette || []).map(hexRgb);
  const out = { pos: [], nor: [], col: [] };
  const cx = sx / 2, cy = sy / 2, cz = sz / 2;
  const s = 1;
  for (const [x, y, z, pi] of sampled) {
    const rgb = palette[pi] || [0.5, 0.55, 0.62];
    for (const face of FACES) {
      const nx = x + face.n[0], ny = y + face.n[1], nz = z + face.n[2];
      if (set.has(`${nx},${ny},${nz}`)) continue;
      const corners = face.v.map((v) => [
        (x + v[0] * s - cx),
        (y + v[1] * s - cy),
        (z + v[2] * s - cz),
      ]);
      // slightly darken the underside; shader handles the rest
      const tint = face.n[1] < 0 ? 0.55 : 1;
      pushQuad(out, corners, face.n, [rgb[0] * tint, rgb[1] * tint, rgb[2] * tint]);
    }
  }
  const radius = Math.sqrt(cx * cx + cy * cy + cz * cz) * 1.05;
  return toMesh(out, radius, { kind: 'schematic', sampled: sampled.length, total, stride });
}

/** 地图：把最高方块高度转成彩色柱体，形成可旋转的 3D 浮雕。 */
export function buildTerrainMesh(terrain, maxCells = 2600) {
  if (!terrain || !Array.isArray(terrain.heights)) return null;
  const W = Number(terrain.width) || 0, H = Number(terrain.height) || 0;
  if (!W || !H) return null;
  const stride = Math.max(1, Math.ceil(W / 54));
  const palette = (terrain.palette || []).map(hexRgb);
  const heights = terrain.heights;
  const colors = terrain.colors;
  const base = Number(terrain.baseY) || 0;
  const vals = [];
  for (let i = 0; i < heights.length; i++) if (heights[i] > -900) vals.push(heights[i]);
  if (!vals.length) return null;
  vals.sort((a, b) => a - b);
  // 用四分位距确定主体地形范围；少数异常高柱/高墙不会把大部分地形压成一片薄板。
  const q1 = vals[Math.floor(vals.length * 0.25)];
  const q3 = vals[Math.floor(vals.length * 0.75)];
  const iqr = Math.max(1, q3 - q1);
  const lo = Math.max(vals[0], q1 - 2 * iqr);
  const hi = Math.min(vals[vals.length - 1], q3 + 3 * iqr);
  const ground = Math.max(Number.isFinite(base) ? base : lo, lo);
  const range = Math.max(1, hi - ground + 1);
  const yScale = Math.max(0.75, Math.min(2.4, 18 / range));
  const out = { pos: [], nor: [], col: [] };
  const cx = W / 2, cz = H / 2;
  let count = 0;
  for (let z = 0; z < H; z += stride) {
    for (let x = 0; x < W; x += stride) {
      const idx = z * W + x;
      const h = heights[idx];
      if (h < -900) continue;
      const clamped = Math.max(ground, Math.min(hi, h));
      const rgb = palette[colors[idx]] || [0.45, 0.5, 0.55];
      const top = (clamped - ground + 1) * yScale;
      const x0 = x - cx, z0 = z - cz, x1 = x0 + stride, z1 = z0 + stride;
      // top
      pushQuad(out, [[x0, top, z0], [x0, top, z1], [x1, top, z1], [x1, top, z0]], [0, 1, 0], rgb);
      // four sides (slightly darker by normal; shader will light them too)
      const side = [rgb[0] * 0.86, rgb[1] * 0.86, rgb[2] * 0.86];
      pushQuad(out, [[x1, 0, z0], [x1, top, z0], [x1, top, z1], [x1, 0, z1]], [1, 0, 0], side);
      pushQuad(out, [[x0, 0, z0], [x0, 0, z1], [x0, top, z1], [x0, top, z0]], [-1, 0, 0], side);
      pushQuad(out, [[x0, 0, z1], [x1, 0, z1], [x1, top, z1], [x0, top, z1]], [0, 0, 1], side);
      pushQuad(out, [[x0, 0, z0], [x0, top, z0], [x1, top, z0], [x1, 0, z0]], [0, 0, -1], side);
      count++;
      if (count >= maxCells) break;
    }
    if (count >= maxCells) break;
  }
  if (!count) return null;
  const cy = (range * yScale) / 2;
  for (let i = 1; i < out.pos.length; i += 3) out.pos[i] -= cy;
  const radius = Math.sqrt((W / 2) ** 2 + (H / 2) ** 2 + (range * yScale / 2) ** 2);
  return toMesh(out, radius, { kind: 'terrain', columns: count, yScale });
}

/* ---------- minimal mat4 ---------- */
function perspective(fovy, aspect, near, far) {
  const f = 1 / Math.tan(fovy / 2);
  return [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0];
}
function lookAt(eye, center, up) {
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const norm = (v) => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const z = norm(sub(eye, center));
  const x = norm(cross(up, z));
  const y = cross(z, x);
  return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1];
}
function mul(a, b) {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    let v = 0;
    for (let k = 0; k < 4; k++) v += a[k * 4 + r] * b[c * 4 + k];
    o[c * 4 + r] = v;
  }
  return o;
}

const VS = `
attribute vec3 aPos;
attribute vec3 aNor;
attribute vec3 aCol;
uniform mat4 uMVP;
varying vec3 vCol;
void main() {
  float l = 0.48 + 0.52 * max(dot(normalize(aNor), normalize(vec3(0.45, 0.9, 0.55))), 0.0);
  vCol = aCol * l;
  gl_Position = uMVP * vec4(aPos, 1.0);
}`;
const FS = `
precision mediump float;
varying vec3 vCol;
void main() { gl_FragColor = vec4(vCol, 1.0); }`;

function compile(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh) || 'shader compile failed');
  return sh;
}

/**
 * @param {HTMLCanvasElement} canvas
 * @param {{mesh: object, autoRotate?: boolean}} opts
 */
export function createVoxelViewer(canvas, opts = {}) {
  const gl = canvas.getContext('webgl', { antialias: true, alpha: true, premultipliedAlpha: false }) ||
    canvas.getContext('experimental-webgl', { antialias: true, alpha: true });
  if (!gl) throw new Error('当前环境不支持 WebGL，无法显示 3D 预览');
  const mesh = opts.mesh;
  if (!mesh || !mesh.count) throw new Error('没有可显示的体素');

  const program = gl.createProgram();
  gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VS));
  gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('3D program link failed');
  gl.useProgram(program);
  const loc = {
    pos: gl.getAttribLocation(program, 'aPos'),
    nor: gl.getAttribLocation(program, 'aNor'),
    col: gl.getAttribLocation(program, 'aCol'),
    mvp: gl.getUniformLocation(program, 'uMVP'),
  };
  const buffers = {};
  for (const [name, data] of [['pos', mesh.positions], ['nor', mesh.normals], ['col', mesh.colors]]) {
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    buffers[name] = b;
  }
  const bind = (name, location, size) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers[name]);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0);
  };
  bind('pos', loc.pos, 3);
  bind('nor', loc.nor, 3);
  bind('col', loc.col, 3);
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.disable(gl.CULL_FACE);
  gl.clearColor(0, 0, 0, 0);

  let yaw = opts.yaw ?? 0.72;
  let pitch = opts.pitch ?? 0.62;
  let distance = opts.distance ?? mesh.radius * 2.55;
  const home = { yaw, pitch, distance };
  let auto = opts.autoRotate !== false;
  let dragging = false;
  let lastX = 0, lastY = 0;
  let raf = 0;
  let lastTs = 0;
  let disposed = false;
  let width = 1, height = 1, dpr = 1;

  const resize = () => {
    if (disposed) return;
    const r = canvas.getBoundingClientRect();
    dpr = Math.min(2, window.devicePixelRatio || 1);
    width = Math.max(1, r.width);
    height = Math.max(1, r.height);
    const pw = Math.max(1, Math.round(width * dpr));
    const ph = Math.max(1, Math.round(height * dpr));
    if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
  };
  resize();
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
  ro?.observe(canvas);

  const onDown = (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    dragging = true;
    lastX = e.clientX; lastY = e.clientY;
    canvas.setPointerCapture?.(e.pointerId);
    canvas.classList.add('dragging');
    e.preventDefault();
  };
  const onMove = (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastX, dy = e.clientY - lastY;
    lastX = e.clientX; lastY = e.clientY;
    yaw -= dx * 0.0075;
    pitch = Math.max(-0.15, Math.min(1.45, pitch + dy * 0.006));
  };
  const onUp = (e) => {
    if (!dragging) return;
    dragging = false;
    canvas.classList.remove('dragging');
    try { canvas.releasePointerCapture?.(e.pointerId); } catch { /* ignore */ }
  };
  const onWheel = (e) => {
    e.preventDefault();
    distance = Math.max(mesh.radius * 1.15, Math.min(mesh.radius * 6, distance * Math.exp(e.deltaY * 0.0012)));
  };
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });

  const draw = () => {
    if (disposed) return;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const eye = [
      Math.sin(yaw) * Math.cos(pitch) * distance,
      Math.sin(pitch) * distance,
      Math.cos(yaw) * Math.cos(pitch) * distance,
    ];
    const mvp = mul(perspective(0.72, width / Math.max(1, height), 0.1, Math.max(5000, distance * 10)), lookAt(eye, [0, 0, 0], [0, 1, 0]));
    gl.uniformMatrix4fv(loc.mvp, false, new Float32Array(mvp));
    gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
  };
  const frame = (ts) => {
    if (disposed) return;
    raf = requestAnimationFrame(frame);
    const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0;
    lastTs = ts;
    if (auto && !dragging) yaw += dt * 0.24;
    draw();
  };
  raf = requestAnimationFrame(frame);
  return {
    mesh,
    resetView() { yaw = home.yaw; pitch = home.pitch; distance = home.distance; },
    setAutoRotate(v) { auto = !!v; },
    getAutoRotate() { return auto; },
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      ro?.disconnect();
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      canvas.removeEventListener('wheel', onWheel);
      try { gl.deleteProgram(program); for (const b of Object.values(buffers)) gl.deleteBuffer(b); } catch { /* ignore */ }
      try { gl.getExtension('WEBGL_lose_context')?.loseContext(); } catch { /* ignore */ }
    },
  };
}
