// Writes apps/web/public/third-party-licenses.txt: the licence text of every runtime package bundled into the web app
// (and their runtime dependencies). Minified bundles drop these notices; BSD/MIT/OFL require shipping them.
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';

const web = join(import.meta.dirname, '../apps/web');
const require = createRequire(join(web, 'package.json'));
const seen = new Map();
function pkgDir(name, from) {
  try { return dirname(createRequire(join(from, 'package.json')).resolve(`${name}/package.json`)); } catch { /* exports may hide package.json */ }
  for (let d = from; d !== dirname(d); d = dirname(d)) if (existsSync(join(d, 'node_modules', name, 'package.json'))) return join(d, 'node_modules', name);
  return null;
}
function walk(name, from) {
  const dir = pkgDir(name, from);
  if (!dir || seen.has(dir)) return;
  const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  const lic = readdirSync(dir).find((f) => /^(licen[cs]e|copying)/i.test(f));
  seen.set(dir, { name: pkg.name, version: pkg.version, license: pkg.license ?? '', text: lic ? readFileSync(join(dir, lic), 'utf8').trim() : '' });
  for (const dep of Object.keys(pkg.dependencies ?? {})) walk(dep, dir);
}
for (const dep of Object.keys(JSON.parse(readFileSync(join(web, 'package.json'), 'utf8')).dependencies)) walk(dep, web);
void require;
const out = [...seen.values()].sort((a, b) => a.name.localeCompare(b.name))
  .map((p) => `${p.name}@${p.version} (${p.license})\n${'-'.repeat(60)}\n${p.text || '(no licence file shipped in the package)'}\n`).join('\n\n');
writeFileSync(join(web, 'public/third-party-licenses.txt'), `crosslah! uses the following open-source software.\n\n${out}`);
console.log(`third-party-licenses.txt: ${seen.size} packages`);
