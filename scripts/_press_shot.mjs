import fs from 'node:fs';

const url = process.argv[2];
const out = process.argv[3];
const target = await fetch('http://127.0.0.1:9222/json/new?about:blank', { method: 'PUT' }).then((r) => r.json());
const ws = new WebSocket(target.webSocketDebuggerUrl);
let seq = 0;
const pending = new Map();
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (!m.id) return;
  const p = pending.get(m.id);
  if (p) { pending.delete(m.id); m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result); }
});
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++seq; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params }));
});
await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1380, height: 900, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url });
await new Promise((r) => setTimeout(r, 7000));
await send('Runtime.evaluate', { expression: `(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.includes('直接开始')); if(b)b.click();})()` });
await new Promise((r) => setTimeout(r, 900));
await send('Runtime.evaluate', { expression: `(()=>{const n=document.querySelector('#nav .nav-item[data-page=downloads]'); n.dispatchEvent(new PointerEvent('pointerover',{bubbles:true,pointerType:'mouse'}));})()` });
await new Promise((r) => setTimeout(r, 800));
await send('Runtime.evaluate', { expression: `(()=>{const n=document.querySelector('#nav .nav-item[data-page=downloads]'); n.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerType:'mouse',button:0}));})()` });
await new Promise((r) => setTimeout(r, 70));
const shot = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
fs.writeFileSync(out, Buffer.from(shot.data, 'base64'));
console.log('saved', out);
await fetch(`http://127.0.0.1:9222/json/close/${target.id}`);
ws.close();
process.exit(0);
