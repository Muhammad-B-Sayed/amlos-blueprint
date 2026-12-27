// Shared helpers for tools/e2e/record.mjs: visible pointer, human-speed typing,
// smooth scrolling, same-origin split view, and ffmpeg conversion.
// Nothing here knows the app's class names: callers pass Playwright locators found by role and name.
import { execFile } from 'node:child_process';
import { mkdir, stat, unlink } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export const VIEWPORT = { width: 1920, height: 1080 };

/** Pause for reading (never used as a substitute for waiting on app state). */
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Verify the dev server is already running before launching Chromium. */
export async function ensureServerReachable(baseUrl) {
  try {
    const res = await fetch(baseUrl, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    throw new Error(
      `App is not reachable at ${baseUrl} (${reason}). Start it first, e.g. \`npx vite --port ${new URL(baseUrl).port || 5207} --strictPort\`.`,
    );
  }
}

/**
 * Init script injected into every top-level document in the Playwright context.
 * Draws a crisp vector arrow cursor and expanding click rings above all app layers.
 * Skips iframes so the side-by-side split view shows one seamless pointer across both screens.
 */
export const CURSOR_INIT_SCRIPT = () => {
  if (window !== window.top) return;

  const STYLE_ID = '__rec-cursor-style';
  const CURSOR_ID = '__rec-cursor';
  const RING_LAYER_ID = '__rec-ring-layer';

  const ensureDom = () => {
    const root = document.documentElement;
    if (!root) return null;

    if (!document.getElementById(STYLE_ID)) {
      const style = document.createElement('style');
      style.id = STYLE_ID;
      style.textContent = `
        #${CURSOR_ID} {
          position: fixed;
          left: 0;
          top: 0;
          width: 28px;
          height: 28px;
          pointer-events: none;
          z-index: 2147483647;
          will-change: transform;
          filter: drop-shadow(0 2px 4px rgba(0, 0, 0, 0.55));
          transition: opacity 120ms ease;
        }
        #${CURSOR_ID} svg {
          display: block;
          width: 28px;
          height: 28px;
          transform-origin: 2px 2px;
          transition: transform 90ms ease-out;
        }
        #${CURSOR_ID}.down svg {
          transform: scale(0.86);
        }
        #${RING_LAYER_ID} {
          position: fixed;
          inset: 0;
          pointer-events: none;
          z-index: 2147483646;
          overflow: hidden;
        }
        .__rec-ring {
          position: fixed;
          width: 14px;
          height: 14px;
          margin-left: -7px;
          margin-top: -7px;
          border-radius: 50%;
          border: 2.5px solid rgba(77, 136, 255, 0.95);
          box-shadow: 0 0 0 1.5px rgba(255, 255, 255, 0.7), 0 0 12px rgba(45, 107, 255, 0.45);
          pointer-events: none;
          animation: __rec-ring-pop 420ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
        }
        @keyframes __rec-ring-pop {
          0% { transform: scale(0.7); opacity: 0.95; }
          100% { transform: scale(3.2); opacity: 0; }
        }
      `;
      (document.head || root).appendChild(style);
    }

    let ringLayer = document.getElementById(RING_LAYER_ID);
    if (!ringLayer) {
      ringLayer = document.createElement('div');
      ringLayer.id = RING_LAYER_ID;
      root.appendChild(ringLayer);
    }

    let el = document.getElementById(CURSOR_ID);
    if (!el) {
      el = document.createElement('div');
      el.id = CURSOR_ID;
      el.innerHTML =
        '<svg viewBox="0 0 28 28" xmlns="http://www.w3.org/2000/svg">' +
        '<path d="M2.5 2.5 L2.5 23.2 L7.8 18.2 L12.2 26.2 L15.2 24.6 L10.8 16.7 L17.8 16.5 Z" ' +
        'fill="#14161a" stroke="#ffffff" stroke-width="1.8" stroke-linejoin="round"/></svg>';
      el.style.transform = `translate3d(${state.x - 2}px, ${state.y - 2}px, 0)`;
      root.appendChild(el);
    }
    return { el, ringLayer };
  };

  const state = { x: 960, y: 540 };

  const setPos = (x, y) => {
    state.x = x;
    state.y = y;
    const dom = ensureDom();
    if (dom) dom.el.style.transform = `translate3d(${x - 2}px, ${y - 2}px, 0)`;
  };

  const glideTo = (tx, ty, durationMs) =>
    new Promise((resolve) => {
      ensureDom();
      const sx = state.x;
      const sy = state.y;
      if (durationMs <= 16 || (Math.abs(tx - sx) < 1 && Math.abs(ty - sy) < 1)) {
        setPos(tx, ty);
        resolve();
        return;
      }
      const start = performance.now();
      const step = (now) => {
        const raw = Math.min(1, (now - start) / durationMs);
        const t = raw < 0.5 ? 4 * raw * raw * raw : 1 - Math.pow(-2 * raw + 2, 3) / 2;
        setPos(sx + (tx - sx) * t, sy + (ty - sy) * t);
        if (raw < 1) requestAnimationFrame(step);
        else resolve();
      };
      requestAnimationFrame(step);
    });

  const pulseClick = (x, y) => {
    setPos(x, y);
    const dom = ensureDom();
    if (!dom) return;
    dom.el.classList.add('down');
    window.setTimeout(() => dom.el.classList.remove('down'), 120);
    const ring = document.createElement('div');
    ring.className = '__rec-ring';
    ring.style.left = `${x}px`;
    ring.style.top = `${y}px`;
    dom.ringLayer.appendChild(ring);
    window.setTimeout(() => ring.remove(), 460);
  };

  window.__recCursor = {
    ensure: (x, y) => {
      if (typeof x === 'number' && typeof y === 'number') setPos(x, y);
      else ensureDom();
    },
    glideTo,
    pulseClick,
    pos: () => ({ x: state.x, y: state.y }),
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => ensureDom(), { once: true });
  } else {
    ensureDom();
  }
};

/** Node-side controller that keeps the visible pointer synced across navigations and iframes. */
export class RecorderCursor {
  constructor(page, timings) {
    this.page = page;
    this.timings = timings;
    this.x = Math.round(VIEWPORT.width * 0.5);
    this.y = Math.round(VIEWPORT.height * 0.5);
  }

  /** Re-mount or sync the visual cursor after any full navigation. */
  async ensure() {
    await this.page.evaluate(({ x, y }) => {
      window.__recCursor?.ensure(x, y);
    }, { x: this.x, y: this.y });
  }

  /** Smoothly glide the visible pointer to viewport coordinates (x, y). */
  async glideTo(tx, ty, durationMs) {
    await this.ensure();
    const dist = Math.hypot(tx - this.x, ty - this.y);
    const ms =
      durationMs ??
      Math.round(
        Math.min(
          this.timings.glideMaxMs,
          Math.max(this.timings.glideMinMs, (dist / 1200) * this.timings.glideMaxMs),
        ),
      );
    await this.page.evaluate(
      ({ x, y, duration }) => window.__recCursor?.glideTo(x, y, duration),
      { x: tx, y: ty, duration: ms },
    );
    await this.page.mouse.move(tx, ty);
    this.x = tx;
    this.y = ty;
  }

  /** Return viewport coordinates for a locator, failing clearly if missing or zero-sized. */
  async targetCoords(locator, { offsetX = 0.5, offsetY = 0.5, dx = 0, dy = 0, timeout, what } = {}) {
    await expectVisible(locator, what ?? String(locator), timeout ?? this.timings.waitTimeoutMs);
    await locator.scrollIntoViewIfNeeded({ timeout: timeout ?? this.timings.waitTimeoutMs });
    const box = await locator.boundingBox();
    if (!box || box.width === 0 || box.height === 0) {
      throw new Error(`${what ?? 'Target'} is in the page but has no size on screen.`);
    }
    return {
      x: Math.round(box.x + box.width * offsetX + dx),
      y: Math.round(box.y + box.height * offsetY + dy),
      box,
    };
  }

  /** Glide to rest on/near a locator without clicking (e.g. pointing at a failed Check). */
  async pointAt(locator, opts = {}) {
    const { x, y } = await this.targetCoords(locator, opts);
    await this.glideTo(x, y, opts.durationMs);
  }

  /** Glide to a locator, pause briefly on hover, show click ring, and perform real mouse click. */
  async click(locator, opts = {}) {
    const { x, y } = await this.targetCoords(locator, opts);
    await this.glideTo(x, y, opts.durationMs);
    await sleep(this.timings.beforeClickMs);
    await this.page.evaluate(({ cx, cy }) => window.__recCursor?.pulseClick(cx, cy), { cx: x, cy: y });
    await this.page.mouse.click(x, y);
  }

  /** Click a text input and type at human speed (40-60 ms/key), never instant fill. */
  async typeInto(locator, text, { submit = true, clear = false } = {}) {
    await this.click(locator);
    await sleep(this.timings.afterFocusMs);
    if (clear) {
      await this.page.keyboard.press('Control+A');
      await this.page.keyboard.press('Backspace');
      await sleep(80);
    }
    const min = this.timings.typeMinMs;
    const max = this.timings.typeMaxMs;
    const span = Math.max(1, max - min);
    for (let i = 0; i < text.length; i += 1) {
      const ch = text[i];
      await this.page.keyboard.type(ch);
      // Deterministic gentle rhythm within [min, max], plus slight breath on spaces/punctuation.
      const base = min + ((i * 17 + ch.charCodeAt(0) * 7) % (span + 1));
      const extra = ch === ' ' || ch === '.' || ch === ',' || ch === '?' ? 18 : 0;
      await sleep(base + extra);
    }
    await sleep(this.timings.beforeSubmitMs);
    if (submit) {
      await this.page.keyboard.press('Enter');
    }
  }
}

/** Wait until a locator is visible, or fail with a plain description of what was missing. */
export async function expectVisible(locator, what, timeoutMs) {
  try {
    await locator.first().waitFor({ state: 'visible', timeout: timeoutMs });
  } catch {
    throw new Error(`Could not see ${what} within ${Math.round(timeoutMs / 1000)}s.`);
  }
}

/**
 * Smoothly scroll the nearest scrolling ancestor of `locator` so the element sits near the top
 * (align 'top'), the middle ('center') or so the container is at its end ('bottom').
 */
export async function smoothScrollIntoView(locator, { align = 'top', marginPx = 20, durationMs = 1500 } = {}) {
  await locator.evaluate(
    (target, { mode, margin, dur }) =>
      new Promise((resolve) => {
        let box = target.parentElement;
        while (box) {
          const oy = getComputedStyle(box).overflowY;
          if (/(auto|scroll)/.test(oy) && box.scrollHeight > box.clientHeight + 2) break;
          box = box.parentElement;
        }
        if (!box) {
          // Nothing scrolls (the page fits): just make sure the target is on screen.
          target.scrollIntoView({ block: 'nearest' });
          return resolve();
        }
        const boxRect = box.getBoundingClientRect();
        const tRect = target.getBoundingClientRect();
        const relTop = tRect.top - boxRect.top + box.scrollTop;
        let dest = relTop - margin;
        if (mode === 'center') dest = relTop - (box.clientHeight - tRect.height) / 2;
        if (mode === 'bottom') dest = box.scrollHeight - box.clientHeight;
        const maxTop = Math.max(0, box.scrollHeight - box.clientHeight);
        const clamped = Math.max(0, Math.min(maxTop, dest));
        const startTop = box.scrollTop;
        if (Math.abs(clamped - startTop) < 2 || dur <= 16) {
          box.scrollTop = clamped;
          return resolve();
        }
        const t0 = performance.now();
        const tick = (now) => {
          const raw = Math.min(1, (now - t0) / dur);
          const eased = raw < 0.5 ? 2 * raw * raw : 1 - Math.pow(-2 * raw + 2, 2) / 2;
          box.scrollTop = startTop + (clamped - startTop) * eased;
          if (raw < 1) requestAnimationFrame(tick);
          else resolve();
        };
        requestAnimationFrame(tick);
      }),
    { mode: align, margin: marginPx, dur: durationMs },
  );
}

/**
 * Serve a same-origin split-screen HTML wrapper at `http://localhost:<port>/__split__`
 * so Room control (left) and Trainee's screen (right) share Chromium's localStorage
 * partition and sync live via storage events without extra browser chrome.
 */
export async function registerSplitRoute(page, port, splitLeftPx = 930) {
  await page.route(`http://localhost:${port}/__split__**`, async (route) => {
    const reqUrl = new URL(route.request().url());
    const query = reqUrl.searchParams.get('q') ?? '';
    const roomSrc = `http://localhost:${port}/live.html${query}#/room`;
    const viewerSrc = `http://localhost:${port}/live.html${query}#/viewer`;
    const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Room control and Trainee's screen</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body { width: 100%; height: 100%; overflow: hidden; background: #121316; }
    .split { display: grid; grid-template-columns: ${splitLeftPx}px 4px 1fr; width: 100%; height: 100%; }
    .divider { background: #0c0d0f; border-left: 1px solid #303238; border-right: 1px solid #303238; }
    iframe { width: 100%; height: 100%; border: 0; display: block; background: #1b1c1e; }
  </style>
</head>
<body>
  <div class="split">
    <iframe id="room-frame" name="room" src="${roomSrc}"></iframe>
    <div class="divider"></div>
    <iframe id="viewer-frame" name="viewer" src="${viewerSrc}"></iframe>
  </div>
</body>
</html>`;
    await route.fulfill({
      status: 200,
      contentType: 'text/html; charset=utf-8',
      body: html,
    });
  });
}

/** Open the split-screen page and wait for both embedded app screens to be ready. */
export async function openSplitView(page, cursor, { port, query, timeoutMs }) {
  const splitUrl = `http://localhost:${port}/__split__?q=${encodeURIComponent(query)}`;
  await page.goto(splitUrl, { waitUntil: 'domcontentloaded' });
  await cursor.ensure();

  const roomFrame = page.frameLocator('#room-frame');
  const viewerFrame = page.frameLocator('#viewer-frame');

  await expectVisible(roomFrame.getByRole('group', { name: 'Mode' }).getByRole('button'), 'the Mode buttons in room control', timeoutMs);
  await expectVisible(viewerFrame.getByRole('main').getByRole('img'), 'the tiles on the trainee screen', timeoutMs);
  // Let tile pictures finish decoding so the first frames are not half loaded.
  for (const frame of page.frames()) {
    await frame.evaluate(() => Promise.all([...document.images].map((img) => img.decode().catch(() => {})))).catch(() => {});
  }
  await page.evaluate(() => document.fonts.ready);
  await cursor.ensure();
  return { roomFrame, viewerFrame };
}

/**
 * Temporarily intercept window.open on the Builder screen so clicking "Room control"
 * or "Trainee's screen" shows the real toolbar click without spawning a separate
 * headless browser tab that would fall outside this video capture.
 */
export async function captureWindowOpen(page) {
  await page.evaluate(() => {
    if (window.__recOrigOpen) return;
    window.__recOrigOpen = window.open;
    window.__recOpenedUrls = [];
    window.open = (url) => {
      window.__recOpenedUrls.push(String(url ?? ''));
      return null;
    };
  });
}

/** Convert raw Playwright WebM recording to H.264 MP4 (30 fps, yuv420p, PowerPoint/Slides/phone safe). */
export async function convertToMp4({ inputPath, outputPath, trimStartSec = 0, fps = 30 }) {
  await mkdir(path.dirname(outputPath), { recursive: true });
  const args = ['-y'];
  if (trimStartSec > 0.05) {
    args.push('-ss', trimStartSec.toFixed(3));
  }
  args.push(
    '-i',
    inputPath,
    '-vf',
    `fps=${fps},scale=1920:1080:flags=lanczos`,
    '-c:v',
    'libx264',
    '-profile:v',
    'high',
    '-level',
    '4.1',
    '-pix_fmt',
    'yuv420p',
    '-crf',
    '20',
    '-preset',
    'medium',
    '-movflags',
    '+faststart',
    '-an',
    outputPath,
  );
  await execFileAsync('ffmpeg', args, { maxBuffer: 10 * 1024 * 1024 });
}

/** Probe an MP4 file for duration, dimensions, codec, pixel format, and size in bytes. */
export async function probeVideo(filePath) {
  const [{ stdout }, info] = await Promise.all([
    execFileAsync('ffprobe', [
      '-v',
      'error',
      '-select_streams',
      'v:0',
      '-show_entries',
      'stream=width,height,codec_name,pix_fmt,r_frame_rate:format=duration',
      '-of',
      'json',
      filePath,
    ]),
    stat(filePath),
  ]);
  const parsed = JSON.parse(stdout);
  const stream = parsed.streams?.[0] ?? {};
  const durationSec = Number(parsed.format?.duration ?? 0);
  return {
    filePath,
    durationSec,
    width: stream.width ?? 0,
    height: stream.height ?? 0,
    codec: stream.codec_name ?? 'unknown',
    pixFmt: stream.pix_fmt ?? 'unknown',
    sizeBytes: info.size,
  };
}

export function formatDuration(seconds) {
  const s = Math.max(0, seconds);
  const mins = Math.floor(s / 60);
  const rem = s - mins * 60;
  return `${mins}:${rem.toFixed(1).padStart(4, '0')} (${s.toFixed(1)}s)`;
}

export function formatBytes(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export async function safeUnlink(filePath) {
  if (!filePath) return;
  try {
    await unlink(filePath);
  } catch {
    // ignore cleanup errors
  }
}

// ---------------------------------------------------------------------------
// WebGL launch (opt-in). Plain `chromium.launch()` above stays as it was, so existing
// recordings are unchanged. Pages with a 3D view call launchWithWebGL() instead: it asks
// for the real GPU first and falls back to SwiftShader (software) when no GPU context comes up.
// ---------------------------------------------------------------------------

/** Real GPU through ANGLE on EGL; about 60 fps on the integrated Radeon instead of 15. */
export const GPU_ARGS = ['--enable-gpu', '--use-angle=gl-egl', '--ignore-gpu-blocklist'];

/** Software WebGL, for machines with no usable GPU. Slow but always works. */
export const SOFTWARE_GL_ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];

const SOFTWARE_RENDERER = /swiftshader|llvmpipe|softpipe|software|basic render/i;

/** Read the WebGL renderer string a page would get. Returns { ok: false, error } when no context comes up. */
export async function probeWebGL(browser) {
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    const info = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
      if (!gl) return { ok: false, error: 'getContext returned null' };
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      return {
        ok: true,
        webgl2: typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext,
        vendor: String(ext ? gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR)),
        renderer: String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)),
        version: String(gl.getParameter(gl.VERSION)),
      };
    });
    if (info.ok) info.software = SOFTWARE_RENDERER.test(info.renderer);
    return info;
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message.split('\n')[0] : String(err) };
  } finally {
    await context.close().catch(() => {});
  }
}

/**
 * Launch Chromium for a WebGL page. With `gpu` (the default) it tries GPU_ARGS and keeps that
 * browser only if a hardware WebGL context comes up; otherwise it relaunches with SOFTWARE_GL_ARGS.
 * Returns { browser, mode: 'gpu' | 'software', gl } where gl is the probeWebGL() result.
 * `args` are extra flags added to either launch; `log` receives one line per decision.
 */
export async function launchWithWebGL(chromium, { executablePath, headless = true, gpu = true, args = [], log = () => {} } = {}) {
  if (gpu) {
    const browser = await chromium.launch({ executablePath, headless, args: [...GPU_ARGS, ...args] });
    const gl = await probeWebGL(browser);
    if (gl.ok && !gl.software) {
      log(`WebGL on the GPU: ${gl.renderer}`);
      return { browser, mode: 'gpu', gl };
    }
    log(`No GPU WebGL context (${gl.ok ? gl.renderer : gl.error}); falling back to software rendering.`);
    await browser.close().catch(() => {});
  }
  const browser = await chromium.launch({ executablePath, headless, args: [...SOFTWARE_GL_ARGS, ...args] });
  const gl = await probeWebGL(browser);
  if (!gl.ok) {
    await browser.close().catch(() => {});
    throw new Error(`Chromium could not create a WebGL context even in software mode (${gl.error}).`);
  }
  log(`WebGL in software: ${gl.renderer}`);
  return { browser, mode: 'software', gl };
}

/**
 * Measure the page's frame rate by counting requestAnimationFrame callbacks for `ms`.
 * A three.js render loop runs inside requestAnimationFrame, so a slow GPU shows up here.
 */
export async function measureFps(page, ms = 2000) {
  return page.evaluate(
    (dur) =>
      new Promise((resolve) => {
        let frames = 0;
        let worst = 0;
        let last = performance.now();
        const start = last;
        const tick = (now) => {
          frames += 1;
          worst = Math.max(worst, now - last);
          last = now;
          if (now - start < dur) requestAnimationFrame(tick);
          else resolve({ fps: (frames * 1000) / (now - start), frames, worstFrameMs: worst });
        };
        requestAnimationFrame(tick);
      }),
    ms,
  );
}
