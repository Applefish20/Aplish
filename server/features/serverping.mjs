/**
 * Minecraft Server List Ping 客户端。
 * 只用于读取陶瓦联机直连地址的公开服务器状态，不进入游戏、不发送账号信息。
 */
import net from 'node:net';

function encodeVarInt(value) {
  let v = Number(value) >>> 0;
  const out = [];
  do {
    let byte = v & 0x7f;
    v >>>= 7;
    if (v) byte |= 0x80;
    out.push(byte);
  } while (v);
  return Buffer.from(out);
}

function decodeVarInt(buf, offset = 0) {
  let value = 0;
  let shift = 0;
  for (let i = 0; i < 5; i++) {
    const pos = offset + i;
    if (pos >= buf.length) return null;
    const byte = buf[pos];
    value |= (byte & 0x7f) << shift;
    if (!(byte & 0x80)) return { value: value >>> 0, size: i + 1 };
    shift += 7;
  }
  throw new Error('VarInt 过长');
}

function mcString(value) {
  const data = Buffer.from(String(value ?? ''), 'utf8');
  return Buffer.concat([encodeVarInt(data.length), data]);
}

function packet(id, payload = Buffer.alloc(0)) {
  const body = Buffer.concat([encodeVarInt(id), payload]);
  return Buffer.concat([encodeVarInt(body.length), body]);
}

export function parseAddress(address) {
  const raw = String(address || '').trim();
  if (!raw) throw new Error('缺少服务器地址');
  let host = raw;
  let port = 25565;
  if (raw.startsWith('[')) {
    const end = raw.indexOf(']');
    if (end > 0) {
      host = raw.slice(1, end);
      const tail = raw.slice(end + 1);
      if (tail.startsWith(':') && tail.length > 1) port = Number(tail.slice(1));
    }
  } else {
    const first = raw.indexOf(':');
    const last = raw.lastIndexOf(':');
    if (first > 0 && first === last) {
      host = raw.slice(0, last);
      port = Number(raw.slice(last + 1));
    }
  }
  if (!host) throw new Error('服务器地址不正确');
  if (!Number.isFinite(port) || port < 1 || port > 65535) throw new Error('服务器端口不正确');
  return { host, port };
}

export function isLoopbackAddress(address) {
  try {
    const { host } = parseAddress(address);
    return host === '127.0.0.1' || host === '::1' || host === 'localhost';
  } catch {
    return false;
  }
}

function pingOnce(host, port, marker, timeoutMs) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host, port });
    let buffer = Buffer.alloc(0);
    let settled = false;
    const finish = (err, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { socket.destroy(); } catch { /* ignore */ }
      if (err) reject(err); else resolve(value);
    };
    const timer = setTimeout(() => finish(new Error('服务器状态请求超时')), timeoutMs);
    socket.setNoDelay(true);
    socket.on('connect', () => {
      const handshake = packet(0x00, Buffer.concat([
        encodeVarInt(765), // 1.20.4；状态查询不依赖精确协议版本
        mcString(host + marker),
        Buffer.from([(port >> 8) & 0xff, port & 0xff]),
        encodeVarInt(1), // next state: status
      ]));
      const request = packet(0x00);
      socket.write(Buffer.concat([handshake, request]));
    });
    socket.on('data', (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);
      try {
        const length = decodeVarInt(buffer, 0);
        if (!length) return;
        if (buffer.length < length.size + length.value) return;
        const body = buffer.subarray(length.size, length.size + length.value);
        const packetId = decodeVarInt(body, 0);
        if (!packetId || packetId.value !== 0) throw new Error('服务器返回了非状态包');
        const strLen = decodeVarInt(body, packetId.size);
        if (!strLen) throw new Error('服务器状态包不完整');
        const start = packetId.size + strLen.size;
        const end = start + strLen.value;
        if (body.length < end) throw new Error('服务器状态包不完整');
        const json = JSON.parse(body.toString('utf8', start, end));
        finish(null, json);
      } catch (e) {
        finish(e);
      }
    });
    socket.on('error', (e) => finish(e));
    socket.on('close', () => {
      if (!settled) finish(new Error('服务器关闭了连接'));
    });
  });
}

function cleanGameVersion(name) {
  const m = /^\d+(?:\.\d+){1,2}/.exec(String(name || '').trim());
  return m ? m[0] : '';
}

function stripLoaderVersion(version, gameVersion) {
  let v = String(version || '').trim();
  if (gameVersion && v.startsWith(gameVersion + '-')) v = v.slice(gameVersion.length + 1);
  if (gameVersion && v.startsWith(gameVersion + '_')) v = v.slice(gameVersion.length + 1);
  return v;
}

const BUILTIN_MODS = new Set(['minecraft', 'forge', 'neoforge', 'fml', 'fml2', 'fml3', 'mcp', 'fabricloader', 'quilt_loader']);

/**
 * 查询服务器状态，并尽量解析 Forge / NeoForge 的模组列表。
 * @returns {Promise<{json:object, gameVersion:string, loaderType:'forge'|'neoforge'|'', loaderVersion:string,
 *   mods:Array<{id:string,version:string}>, truncated:boolean, marker:string}>}
 */
export async function pingServer(address, { timeoutMs = 5500 } = {}) {
  const { host, port } = parseAddress(address);
  const markers = ['\0FML2\0', '\0FML3\0', ''];
  let lastJson = null;
  let lastError = null;
  let usedMarker = '';
  for (const marker of markers) {
    try {
      const json = await pingOnce(host, port, marker, timeoutMs);
      lastJson = json;
      usedMarker = marker;
      if (json?.forgeData || json?.neoforgeData) break;
    } catch (e) {
      lastError = e;
    }
  }
  if (!lastJson) throw lastError || new Error('无法读取服务器状态');
  const forge = lastJson.neoforgeData || lastJson.forgeData || null;
  const loaderType = lastJson.neoforgeData ? 'neoforge' : lastJson.forgeData ? 'forge' : '';
  const gameVersion = cleanGameVersion(lastJson.version?.name);
  const rawMods = Array.isArray(forge?.mods) ? forge.mods : [];
  const seen = new Set();
  const mods = [];
  for (const raw of rawMods) {
    const id = String(raw?.modId || raw?.id || '').trim();
    if (!id || BUILTIN_MODS.has(id.toLowerCase())) continue;
    const key = id.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    mods.push({
      id,
      version: String(raw?.modmarker || raw?.version || raw?.marker || '').trim(),
    });
  }
  const loaderMod = rawMods.find((m) => String(m?.modId || m?.id || '').toLowerCase() === loaderType);
  return {
    json: lastJson,
    gameVersion,
    loaderType,
    loaderVersion: loaderMod ? stripLoaderVersion(loaderMod.modmarker || loaderMod.version, gameVersion) : '',
    mods,
    truncated: forge?.truncated === true,
    marker: usedMarker,
  };
}
