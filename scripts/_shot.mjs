import fs from 'node:fs';
import path from 'node:path';

const url = process.argv[2];
const out = process.argv[3];
const width = Number(process.argv[4]) || 1380;
const height = Number(process.argv[5]) || 900;
const wait = Number(process.argv[6]) || 9000;

if (!url || !out) {
  console.error('usage: node _shot.mjs <url> <out.png> [width] [height] [waitMs]');
  process.exit(2);
}

const target = await fetch(`http://127.0.0.1:9222/json/new?${encodeURIComponent('about:blank')}`, { method: 'PUT' }).then((r) => r.json());
const ws = new WebSocket(target.webSocketDebuggerUrl);
let seq = 0;
const pending = new Map();

ws.addEventListener('message', (event) => {
  const msg = JSON.parse(event.data);
  if (!msg.id) return;
  const entry = pending.get(msg.id);
  if (!entry) return;
  pending.delete(msg.id);
  if (msg.error) entry.reject(new Error(msg.error.message));
  else entry.resolve(msg.result);
});

function send(method, params = {}) {
  const id = ++seq;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}

await new Promise((resolve, reject) => {
  ws.addEventListener('open', resolve, { once: true });
  ws.addEventListener('error', reject, { once: true });
});

await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
if (process.env.SHOT_PRE) {
  await send('Page.addScriptToEvaluateOnNewDocument', { source: process.env.SHOT_PRE });
}
await send('Page.navigate', { url });
await new Promise((r) => setTimeout(r, wait));
if (process.env.SHOT_AFTER) {
  await send('Runtime.evaluate', { expression: process.env.SHOT_AFTER, awaitPromise: true });
  await new Promise((r) => setTimeout(r, Number(process.env.SHOT_AFTER_WAIT) || 1600));
}

const info = await send('Runtime.evaluate', {
  expression: `JSON.stringify({ title: document.title, hash: location.hash, text: (document.querySelector('#page')?.innerText || document.body.innerText || '').slice(0, 500) })`,
  returnByValue: true,
});
console.log(info.result?.value || '');

const shot = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, Buffer.from(shot.data, 'base64'));
console.log('saved', out, fs.statSync(out).size);
await fetch(`http://127.0.0.1:9222/json/close/${target.id}`);
ws.close();
process.exit(0);
