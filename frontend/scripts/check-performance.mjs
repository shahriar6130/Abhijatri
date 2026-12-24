// Performance budgets for CI (#156, Platform-Foundation 19.4). Run after `npm run build`:
//   node scripts/check-performance.mjs
// Fails when
//   - the stored app shell (what the service worker precaches) is over 1 MiB,
//   - the first JavaScript or CSS is over budget (gzip), or
//   - a guide's name and summary would not be visible within 5 s on the Slow 3G profile.
// The Slow 3G time is a model of the network, not a browser run: round trips at 400 ms and bytes at
// 400 kbps for what the boot screen needs (the prerendered HTML, boot.css and boot.js). It checks the
// part this repository controls: if the HTML grows or the boot screen starts waiting for more files,
// the check fails.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { guidePageHtml } from './guide-html.mjs';
import { MANIFEST_ICONS, SHELL_GLOB } from './shell.mjs';

const KiB = 1024;
export const BUDGET = {
  shellBytes: 1024 * KiB,
  entryJsGzip: 200 * KiB,
  entryCssGzip: 50 * KiB,
  guideVisibleMs: 5000,
};
export const SLOW_3G = { rttMs: 400, bytesPerSecond: 400_000 / 8 };
/** DNS, TCP, TLS (2) and the HTML request; then one more for boot.css and boot.js, fetched together. */
const ROUND_TRIPS_BEFORE_HTML = 5;
const ROUND_TRIPS_AFTER_HTML = 1;

const gz = (bytes) => gzipSync(bytes, { level: 9 }).length;

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

/** A glob of scripts/shell.mjs as a test: `**`, `*` and `{a,b}` are all it uses. */
export function globToRegExp(glob) {
  let out = '';
  for (let i = 0; i < glob.length; i += 1) {
    const c = glob[i];
    if (c === '*' && glob[i + 1] === '*') { out += '.*'; i += 1; if (glob[i + 1] === '/') i += 1; }
    else if (c === '*') out += '[^/]*';
    else if (c === '{') { const end = glob.indexOf('}', i); out += `(?:${glob.slice(i + 1, end).split(',').join('|')})`; i = end; }
    else out += c.replace(/[.+^$()|[\]\\?]/g, '\\$&');
  }
  return new RegExp(`^${out}$`);
}

/** The files the service worker precaches (scripts/shell.mjs), plus the manifest icons; not sw.js itself. */
export function shellFiles(dist) {
  const take = SHELL_GLOB.globPatterns.map(globToRegExp);
  const skip = SHELL_GLOB.globIgnores.map(globToRegExp);
  const files = walk(dist)
    .map((path) => relative(dist, path).split(sep).join('/'))
    .filter((path) => path !== 'sw.js' && take.some((re) => re.test(path)) && !skip.some((re) => re.test(path)));
  return [...files, ...MANIFEST_ICONS.filter((icon) => walk(dist).some((path) => relative(dist, path).split(sep).join('/') === icon))];
}

/** The files a built JavaScript file imports statically (it cannot run without them), as dist paths. */
export function staticImports(code, from) {
  const dir = from.includes('/') ? from.slice(0, from.lastIndexOf('/') + 1) : '';
  const out = new Set();
  // `import x from"./a.js"`, `import"./a.js"`, `export{x}from"./a.js"`; not `import("./a.js")`.
  for (const m of code.matchAll(/(?:\bimport|\bexport)\s*(?:[\w$*{},\s]+?\s*from\s*)?["'](\.{1,2}\/[^"']+)["']/g)) {
    const parts = (dir + m[1]).split('/');
    const path = [];
    for (const part of parts) {
      if (part === '.' || part === '') continue;
      if (part === '..') path.pop();
      else path.push(part);
    }
    out.add(path.join('/'));
  }
  return [...out];
}

/** Milliseconds until the boot screen with a guide's name shows, on Slow 3G. */
export function guideVisibleMs(htmlGzipBytes, bootGzipBytes, net = SLOW_3G) {
  const transfer = ((htmlGzipBytes + bootGzipBytes) / net.bytesPerSecond) * 1000;
  return (ROUND_TRIPS_BEFORE_HTML + ROUND_TRIPS_AFTER_HTML) * net.rttMs + transfer;
}

/** A long guide, so the check covers the largest summaries the content guide allows. */
const SAMPLE_GUIDE = {
  id: 'sample',
  name_bn: 'সাজেক ভ্যালি, রাঙামাটি',
  name_en: 'Sajek Valley, Rangamati',
  summary_bn: 'মেঘের উপরে পাহাড়ি গ্রাম; '.repeat(20),
  summary_en: 'A hill village above the clouds; '.repeat(20),
};

export function check(dist) {
  const problems = [];
  const read = (path) => readFileSync(join(dist, path));
  const shell = shellFiles(dist).reduce((sum, path) => sum + statSync(join(dist, path)).size, 0);
  if (shell > BUDGET.shellBytes) problems.push(`app shell is ${(shell / KiB).toFixed(0)} KiB, over ${BUDGET.shellBytes / KiB} KiB`);
  // A stored file that needs a file left out of the store would fail offline.
  const stored = new Set(shellFiles(dist));
  for (const file of stored) {
    if (!file.endsWith('.js')) continue;
    for (const needed of staticImports(read(file).toString('utf8'), file)) {
      if (needed.endsWith('.js') && !stored.has(needed)) problems.push(`${file} needs ${needed}, which is not in the app shell, so it would fail offline`);
    }
  }

  const index = read('index.html').toString('utf8');
  const entryJs = [...index.matchAll(/<script[^>]+src="\/(assets\/[^"]+\.js)"/g)].map((m) => m[1]);
  const entryCss = [...index.matchAll(/<link[^>]+href="\/(assets\/[^"]+\.css)"/g)].map((m) => m[1]);
  const jsGz = entryJs.reduce((sum, path) => sum + gz(read(path)), 0);
  const cssGz = entryCss.reduce((sum, path) => sum + gz(read(path)), 0);
  if (jsGz > BUDGET.entryJsGzip) problems.push(`first JavaScript is ${(jsGz / KiB).toFixed(0)} KiB gzip, over ${BUDGET.entryJsGzip / KiB}`);
  if (cssGz > BUDGET.entryCssGzip) problems.push(`first CSS is ${(cssGz / KiB).toFixed(0)} KiB gzip, over ${BUDGET.entryCssGzip / KiB}`);
  if (/fonts\/[^"')]+\.woff2/.test(entryCss.map((path) => read(path).toString('utf8')).join(''))) {
    problems.push('the first CSS starts the web fonts; they belong in fonts.css, loaded after the first content');
  }

  const guideHtml = guidePageHtml(index, SAMPLE_GUIDE);
  const bootGz = gz(read('boot.css')) + gz(read('boot.js'));
  const visible = guideVisibleMs(gz(Buffer.from(guideHtml)), bootGz);
  if (visible > BUDGET.guideVisibleMs) problems.push(`guide name visible after ${(visible / 1000).toFixed(1)} s on Slow 3G, over 5 s`);

  return { problems, numbers: { shellKiB: Math.round(shell / KiB), entryJsGzipKiB: Math.round(jsGz / KiB), entryCssGzipKiB: Math.round(cssGz / KiB), guideVisibleS: Number((visible / 1000).toFixed(2)) } };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const dist = fileURLToPath(new URL('../dist/', import.meta.url));
  const { problems, numbers } = check(dist);
  console.log(JSON.stringify(numbers));
  if (problems.length) {
    for (const problem of problems) console.error(`performance budget: ${problem}`);
    process.exit(1);
  }
}
