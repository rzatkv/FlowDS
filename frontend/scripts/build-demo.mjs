// Build the GitHub Pages demo into dist/gh-pages (text files only, so it
// can be published with the GitHub MCP push_files tool):
//   node scripts/build-demo.mjs
// Demo mode itself lives in src/app/core/demo.ts and only activates on
// *.github.io / under the /FlowDS/ base path; the live panel is untouched.
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const browser = path.join(root, 'dist', 'demo', 'browser');
const out = path.join(root, 'dist', 'gh-pages');

execSync('npx ng build --base-href /FlowDS/ --output-path dist/demo', {
  cwd: root, stdio: 'inherit',
});

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

// Fonts: inline Vazirmatn + Inter (fa/en UI) as data URIs so the demo
// needs no binary font files; drop the other subsets' @font-face rules
// so nothing 404s (those languages fall back to system fonts in demo).
const inlineFonts = /media\/(vazirmatn-[a-z-]+|inter-latin(-ext)?)-wght-normal-[A-Z0-9]+\.woff2/;
for (const name of fs.readdirSync(browser)) {
  const src = path.join(browser, name);
  if (fs.statSync(src).isDirectory()) continue;
  if (/^(ngsw|safety-worker|worker-basic)/.test(name)) continue; // SW off in demo
  if (name.startsWith('styles-') && name.endsWith('.css')) {
    let css = fs.readFileSync(src, 'utf8');
    css = css.replace(/@font-face\{[^}]*\}/g, (rule) => {
      const m = /url\("?(?:\.\/)?(media\/[^")]+)"?\)/.exec(rule);
      if (!m) return rule;
      if (!inlineFonts.test(m[1])) return '';
      const data = fs.readFileSync(path.join(browser, m[1])).toString('base64');
      return rule.replace(m[0], `url("data:font/woff2;base64,${data}")`);
    });
    fs.writeFileSync(path.join(out, name), css);
    continue;
  }
  if (name === 'index.html') {
    const html = fs.readFileSync(src, 'utf8')
      .replace('icons/apple-touch-icon.png', 'icons/icon-192.svg');
    fs.writeFileSync(path.join(out, name), html);
    fs.writeFileSync(path.join(out, '404.html'), html); // SPA fallback
    continue;
  }
  if (name === 'manifest.webmanifest') {
    const manifest = JSON.parse(fs.readFileSync(src, 'utf8'));
    manifest.id = '/FlowDS/';
    manifest.start_url = '/FlowDS/';
    manifest.scope = '/FlowDS/';
    manifest.icons = [
      { src: 'icons/icon-192.svg', sizes: '192x192', type: 'image/svg+xml', purpose: 'any' },
      { src: 'icons/icon-512.svg', sizes: '512x512', type: 'image/svg+xml', purpose: 'any' },
    ];
    fs.writeFileSync(path.join(out, name), JSON.stringify(manifest, null, 2));
    continue;
  }
  fs.copyFileSync(src, path.join(out, name));
}

fs.mkdirSync(path.join(out, 'icons'), { recursive: true });
for (const name of fs.readdirSync(path.join(browser, 'icons'))) {
  if (name.endsWith('.svg')) {
    fs.copyFileSync(path.join(browser, 'icons', name), path.join(out, 'icons', name));
  }
}
fs.writeFileSync(path.join(out, '.nojekyll'), '');

const files = [];
(function walk(dir, rel = '') {
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name);
    if (fs.statSync(p).isDirectory()) walk(p, `${rel}${name}/`);
    else files.push(`${rel}${name}`);
  }
})(out);
for (const f of files) {
  const buf = fs.readFileSync(path.join(out, f));
  if (buf.includes(0)) throw new Error(`binary file in demo output: ${f}`);
}
console.log(`demo ready: ${files.length} text files in dist/gh-pages`);
