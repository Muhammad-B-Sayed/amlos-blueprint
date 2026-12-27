// Proves the delivered apps' page (dist/live.html) loads no assistant code.
// Run after `npm run build`: `npm run check:live`. Exits 1 if any JS that live.html loads,
// following static and dynamic imports through shared chunks, holds an assistant marker.
// It also prints how many bytes of JS and CSS each page loads.
// Two more checks keep the first one honest:
// - the source check walks the imports of src/live.tsx and fails if any file it reaches is assistant code
//   or a design-tool screen, so code that carries no marker string is still caught;
// - the 3D room (src/ui/room3d/, three.js, camera-controls) must not reach live.html either, by source or in the build;
// - the freshness check fails if any source file is newer than the build being checked.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const DIST = path.resolve(process.argv[2] ?? 'dist');

// Strings that only assistant code carries. Minifiers keep string literals as they are.
const MARKERS = [
  // src/agent/prompt.ts, one of the model's rules.
  ['prompt rules', 'Labels and messages are plain, short and in sentence case'],
  // src/agent/agent.ts, ROUTE_PATH: the dev-server route the client calls.
  ['agent route', '/api/agent'],
  // src/agent/replay.ts, NEEDS_LIVE.
  ['replay', 'needs the live assistant, which is not connected right now'],
];

// Strings only the 3D room's code carries: three.js sets window.__THREE__, camera-controls names itself,
// and src/ui/room3d/Room3D.tsx holds the plain note below. live.html must hold none of them.
const ROOM3D_MARKERS = [
  ['three.js', '__THREE__'],
  ['camera-controls', 'CameraControls'],
  ['3D room', 'Built from the Design. Furniture shapes and finishes are estimates.'],
];

/** The assets a built HTML page loads directly: scripts, module preloads and stylesheets. */
function pageAssets(html) {
  const out = [];
  for (const m of html.matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)="([^"]+)"/g)) {
    if (/\.(m?js|css)$/.test(m[1])) out.push(m[1]);
  }
  return out;
}

/** Relative module specifiers a JS chunk imports, statically or dynamically. */
function chunkImports(code) {
  const out = new Set();
  const patterns = [/\bfrom\s*["']([^"']+)["']/g, /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g, /\bimport\s*["']([^"']+)["']/g];
  for (const re of patterns) for (const m of code.matchAll(re)) if (/^\.{0,2}\//.test(m[1])) out.add(m[1]);
  // Vite's preload helper lists dynamic-import dependencies as plain asset paths.
  for (const m of code.matchAll(/["']((?:\.{0,2}\/)?assets\/[^"']+\.(?:m?js|css))["']/g)) out.add(m[1]);
  return out;
}

function resolveAsset(spec, fromFile) {
  if (spec.startsWith('/')) return path.join(DIST, spec);
  if (spec.startsWith('assets/')) return path.join(DIST, spec);
  return path.resolve(path.dirname(fromFile), spec);
}

/** Every file a page loads, walking JS imports to the end. */
function walkPage(htmlName) {
  const htmlPath = path.join(DIST, htmlName);
  if (!existsSync(htmlPath)) throw new Error(`${htmlPath} is missing. Run \`npm run build\` first.`);
  const seen = new Set();
  const queue = pageAssets(readFileSync(htmlPath, 'utf8')).map((s) => resolveAsset(s, htmlPath));
  while (queue.length) {
    const file = queue.shift();
    if (seen.has(file)) continue;
    if (!existsSync(file)) throw new Error(`${htmlName} loads ${path.relative(DIST, file)}, which is not in ${DIST}.`);
    seen.add(file);
    if (file.endsWith('.css')) continue;
    for (const spec of chunkImports(readFileSync(file, 'utf8'))) queue.push(resolveAsset(spec, file));
  }
  return [...seen].sort();
}

const ROOT = process.cwd();
const LIVE_ENTRY = 'src/live.tsx';
// Source the delivered apps must never reach: the assistant, the services that bind it, the design tool's screens.
const FORBIDDEN = [/^src\/agent\//, /^src\/services\.ts$/, /^src\/main\.tsx$/, /^src\/room\.tsx$/, /^src\/screens\/(start|builder|approval)\//, /^src\/ui\/room3d\//];
const EXTS = ['', '.ts', '.tsx', '/index.ts', '/index.tsx'];

/** Relative specifiers a source file imports or re-exports. Type-only statements are erased by the compiler, so they are skipped. */
function sourceImports(code) {
  const out = [];
  const stmt = /(?:^|[\n;])\s*(?:import|export)\s+(type\s+)?(?:[^'";]*?\sfrom\s*)?["']([^"']+)["']/g;
  for (const m of code.matchAll(stmt)) if (!m[1]) out.push(m[2]);
  for (const m of code.matchAll(/\bimport\s*\(\s*["']([^"']+)["']\s*\)/g)) out.push(m[1]);
  return out.filter((spec) => spec.startsWith('.'));
}

/** Every source file reachable from the delivered apps' entry, each with the file that first imported it. */
function walkSource() {
  const from = new Map([[LIVE_ENTRY, null]]);
  const queue = [LIVE_ENTRY];
  while (queue.length) {
    const file = queue.shift();
    if (!/\.tsx?$/.test(file)) continue;
    for (const spec of sourceImports(readFileSync(path.join(ROOT, file), 'utf8'))) {
      const base = path.posix.join(path.posix.dirname(file), spec.replace(/\?.*$/, ''));
      const hit = EXTS.map((e) => base + e).find((f) => existsSync(path.join(ROOT, f)) && statSync(path.join(ROOT, f)).isFile());
      if (!hit) throw new Error(`${file} imports "${spec}", which the source check cannot find.`);
      if (!from.has(hit)) {
        from.set(hit, file);
        queue.push(hit);
      }
    }
  }
  return from;
}

function importChain(from, file) {
  const chain = [];
  for (let f = file; f; f = from.get(f)) chain.unshift(f);
  return chain.join(' -> ');
}

/** The newest change time under the sources the build reads. */
function newestSource() {
  let newest = { file: '', time: 0 };
  const visit = (rel) => {
    const st = statSync(path.join(ROOT, rel));
    if (st.isDirectory()) for (const name of readdirSync(path.join(ROOT, rel))) visit(path.posix.join(rel, name));
    else if (st.mtimeMs > newest.time) newest = { file: rel, time: st.mtimeMs };
  };
  for (const rel of ['src', 'index.html', 'live.html', 'room.html', 'vite.config.ts']) if (existsSync(path.join(ROOT, rel))) visit(rel);
  return newest;
}

function bytes(files, ext) {
  return files.filter((f) => f.endsWith(ext)).reduce((n, f) => n + statSync(f).size, 0);
}

function kb(n) {
  return `${(n / 1024).toFixed(1)} kB`;
}

try {
  const pages = { 'index.html': walkPage('index.html'), 'live.html': walkPage('live.html') };
  if (existsSync(path.join(DIST, 'room.html'))) pages['room.html'] = walkPage('room.html');
  for (const [name, files] of Object.entries(pages)) {
    const js = bytes(files, '.js');
    const css = bytes(files, '.css');
    console.log(`${name}: ${js} bytes JS (${kb(js)}), ${css} bytes CSS (${kb(css)}), ${files.length} files`);
    for (const f of files) console.log(`  ${path.relative(DIST, f)}  ${statSync(f).size}`);
  }

  const newest = newestSource();
  const built = statSync(path.join(DIST, 'live.html')).mtimeMs;
  if (newest.time > built) throw new Error(`${newest.file} changed after ${path.relative(ROOT, DIST) || DIST} was built. Run \`npm run build\` again.`);

  const reached = walkSource();
  const reachedBad = [...reached.keys()].filter((f) => FORBIDDEN.some((re) => re.test(f)));
  if (reachedBad.length) {
    console.error('FAIL: the delivered apps import code they must not hold (assistant code, a design-tool screen or the 3D room):');
    for (const f of reachedBad) console.error(`  ${importChain(reached, f)}`);
    process.exit(1);
  }
  console.log(`source: ${LIVE_ENTRY} reaches ${reached.size} files, none of them assistant code, a design-tool screen or the 3D room.`);

  const hits = [];
  for (const file of pages['live.html'].filter((f) => f.endsWith('.js'))) {
    const code = readFileSync(file, 'utf8');
    for (const [what, marker] of MARKERS) if (code.includes(marker)) hits.push(`${path.relative(DIST, file)} holds the ${what} marker "${marker}"`);
    for (const [what, marker] of ROOM3D_MARKERS) if (code.includes(marker)) hits.push(`${path.relative(DIST, file)} holds the ${what} marker "${marker}" (3D room code)`);
  }
  // The design tool's own page must still carry the assistant, or the markers have gone stale.
  const mainCode = pages['index.html'].filter((f) => f.endsWith('.js')).map((f) => readFileSync(f, 'utf8')).join('\n');
  const stale = MARKERS.filter(([, marker]) => !mainCode.includes(marker)).map(([what]) => what);

  // The 3D markers must still be in the design tool's bundle (its lazy 3D chunk), or they have gone stale.
  const stale3d = ROOM3D_MARKERS.filter(([, marker]) => !mainCode.includes(marker)).map(([what]) => what);

  if (hits.length) {
    console.error('FAIL: live.html loads assistant or 3D room code:');
    for (const h of hits) console.error(`  ${h}`);
    process.exit(1);
  }
  if (stale.length === MARKERS.length) {
    console.error('FAIL: no marker appears in index.html either, so the check proves nothing. Update MARKERS.');
    process.exit(1);
  }
  if (stale3d.length) {
    console.error(`FAIL: the 3D room markers are missing from index.html's bundle too, so that check proves nothing: ${stale3d.join(', ')}. Update ROOM3D_MARKERS.`);
    process.exit(1);
  }
  if (stale.length) console.log(`note: not in the design tool's bundle either (tree-shaken there too): ${stale.join(', ')}`);
  console.log(`OK: live.html loads no assistant code and no 3D room code (${reached.size} source files walked, ${MARKERS.length + ROOM3D_MARKERS.length} markers checked in the build).`);
} catch (err) {
  console.error(`FAIL: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
}
