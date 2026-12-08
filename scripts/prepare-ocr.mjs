// Ship the browser-only distribution assets; no third-party code is fetched at runtime.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, copyFileSync, readdirSync, existsSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const out = resolve('public/ocr');
const stamp = 'tesseract-6.0.1-core-6.1.2-eng-1.0.0';
if (existsSync(join(out, stamp)) && existsSync(join(out, 'eng.traineddata.gz'))) process.exit(0);
const tmp = mkdtempSync(join(tmpdir(), 'pdfchat-ocr-'));
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
function unpack(spec, dir) {
  const result = JSON.parse(execFileSync(npm, ['pack', spec, '--json', '--ignore-scripts', '--pack-destination', tmp], { encoding: 'utf8', shell: process.platform === 'win32' }));
  const target = join(tmp, dir);
  mkdirSync(target);
  execFileSync('tar', ['-xzf', join(tmp, result[0].filename), '-C', target]);
  return join(target, 'package');
}
try {
  const api = unpack('tesseract.js@6.0.1', 'api');
  const core = unpack('tesseract.js-core@6.1.2', 'core');
  const eng = unpack('@tesseract.js-data/eng@1.0.0', 'eng');
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  for (const name of ['tesseract.min.js', 'worker.min.js']) copyFileSync(join(api, 'dist', name), join(out, name));
  for (const name of readdirSync(core)) if (/^tesseract-core.*\.wasm(?:\.js)?$/.test(name)) copyFileSync(join(core, name), join(out, name));
  copyFileSync(join(eng, '4.0.0_best_int', 'eng.traineddata.gz'), join(out, 'eng.traineddata.gz'));
  for (const [name, dir] of [['tesseract-js', api], ['tesseract-core', core], ['english-data', eng]]) {
    for (const file of readdirSync(dir).filter(x => /^(license|notice|copying)(\.|$)/i.test(x))) copyFileSync(join(dir, file), join(out, name + '-' + file));
  }
  writeFileSync(join(out, stamp), '');
  console.log('Self-hosted OCR assets ready.');
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
