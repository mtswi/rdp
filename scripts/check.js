'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');

function checkJsSyntax(relPath) {
  const fullPath = path.join(root, relPath);
  execFileSync(process.execPath, ['--check', fullPath], { stdio: 'inherit' });
}

const jsTargets = [
  'db.js',
  'server.js',
  'worker.js',
  'shared/validation.js',
  'scripts/check.js',
  ...fs.readdirSync(path.join(root, 'public', 'js'))
    .filter((f) => f.endsWith('.js'))
    .sort()
    .map((f) => path.join('public', 'js', f))
];

for (const target of jsTargets) {
  checkJsSyntax(target);
}

JSON.parse(fs.readFileSync(path.join(root, 'wrangler.jsonc'), 'utf8'));

if (fs.existsSync(path.join(root, 'rdp_pesantren.html'))) {
  throw new Error('Duplicate root rdp_pesantren.html should not exist; use public/rdp_pesantren.html');
}

const html = fs.readFileSync(path.join(root, 'public', 'rdp_pesantren.html'), 'utf8');
const coreJs = fs.readFileSync(path.join(root, 'public', 'js', 'core.js'), 'utf8');
const verMatch = coreJs.match(/const RDP_ASSET_VERSION\s*=\s*'([^']+)'/);
if (!verMatch) {
  throw new Error('RDP_ASSET_VERSION missing in public/js/core.js');
}
const expectedVer = verMatch[1];

const assetRefs = [...html.matchAll(/(?:href|src)="(\/(?:assets|js)\/[^"]+)"/g)].map((m) => m[1]);
for (const ref of assetRefs) {
  const [urlPath, qs] = ref.split('?');
  const diskPath = path.join(root, 'public', urlPath.replace(/^\/+/, ''));
  if (!fs.existsSync(diskPath)) {
    throw new Error(`Referenced static asset missing on disk: ${ref} -> ${diskPath}`);
  }
  if (urlPath === '/assets/tailwind.min.css' || urlPath === '/assets/app.css' || urlPath.startsWith('/js/')) {
    if (qs !== `v=${expectedVer}`) {
      throw new Error(`Asset version mismatch for ${ref}: expected ?v=${expectedVer}`);
    }
  }
}

console.log(`Check OK (${jsTargets.length} JS files syntax-checked, ${assetRefs.length} asset links verified, v=${expectedVer})`);
