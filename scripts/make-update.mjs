/**
 * 生成自动更新清单。
 * 用法：node scripts/make-update.mjs ../Aplish-4.1.3-win64-full.zip "更新说明"
 * 可选环境变量 REPO=owner/name、RELEASE_TAG=v4.1.3。
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const zipPath = path.resolve(process.argv[2] || '');
if (!process.argv[2]) throw new Error('用法：node scripts/make-update.mjs <release.zip> ["更新说明"]');
const pkg = JSON.parse(await fsp.readFile(path.join(ROOT, 'package.json'), 'utf8'));
const version = pkg.version;
const repo = process.env.REPO || 'Applefish20/Aplish';
const tag = process.env.RELEASE_TAG || `v${version}`;
const fileName = path.basename(zipPath);
const sha256 = await new Promise((resolve, reject) => {
  const hash = crypto.createHash('sha256');
  const stream = fs.createReadStream(zipPath);
  stream.on('error', reject);
  stream.on('data', (chunk) => hash.update(chunk));
  stream.on('end', () => resolve(hash.digest('hex')));
});
const data = {
  version,
  url: `https://github.com/${repo}/releases/download/${tag}/${encodeURIComponent(fileName)}`,
  sha256,
  published: new Date().toISOString().slice(0, 10),
  notes: process.argv[3] || `Aplish Launcher ${version}`,
};
await fsp.writeFile(path.join(ROOT, 'update.json'), JSON.stringify(data, null, 2) + '\n', 'utf8');
console.log(`update.json -> ${version} ${sha256}`);
