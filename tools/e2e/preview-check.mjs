// Run with Vite up. CHROMIUM=/path/to/chrome PORT=5173 node tools/e2e/preview-check.mjs
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { launchWithWebGL } from './record-lib.mjs';

const base = 'http://127.0.0.1:' + (process.env.PORT || 5173);
const executablePath = process.env.CHROMIUM || (existsSync(chromium.executablePath()) ? chromium.executablePath() : '/usr/bin/chromium');
const { browser } = await launchWithWebGL(chromium, { executablePath });
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 810 } });
  page.on('pageerror', err => errors.push(err.message));
  page.setDefaultTimeout(15000);
  const button = name => page.getByRole('button', { name, exact: true });
  const tab = name => page.getByRole('tab', { name, exact: true }).click();
  const preview = page.locator('.cv-frame-wrap');
  await page.goto(base + '/?replay=1#/builder');
  await page.locator('[data-preview=model] canvas').waitFor();
  assert.match(await preview.innerText(), /185 px/);
  assert.match(await preview.innerText(), /Corridor door/);
  await page.getByRole('button', { name: /^Zoom Camera B on the hand/ }).click();
  await preview.getByText(/2190 px/).waitFor();
  assert.equal(await button('Camera B').getAttribute('aria-pressed'), 'true');
  await tab('3D room');
  await page.locator('.r3-canvas').waitFor();
  assert.equal(await button('Clean view').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('.r3w-inset').count(), 0);
  await button('Clean view').click();
  await page.locator('.r3w-inset').waitFor();
  await tab('Camera view');
  await page.locator('[data-preview=model] canvas').waitFor();
  assert.equal(await page.locator('canvas').count(), 1);

  await page.goto(base + '/room.html');
  await page.locator('.r3-example select').selectOption('convocation-hall');
  await button('AI panorama').click();
  await page.locator('.r3[data-pano][data-view="walk"]').waitFor();
  await page.getByText(/AI reconstruction from public references/).waitFor();
  const at = id => page.waitForFunction(spot => {
    const pano = window.__room3d.room.getLayer('pano');
    return pano.currentId === spot && !pano.busy && !pano.error && pano.alpha === 1 && pano.mix === 1;
  }, id);
  await at('aisle');
  assert.equal(await page.locator('.r3-side, .r3w-inset, .r3-label-crop').count(), 0);
  await button('On stage').click();
  await at('stage');
  await page.locator('.r3-bar').getByText('Camera', { exact: true }).click();
  await page.locator('.r3[data-view="camera"][data-look="model"] .r3-side').waitFor();
  assert.equal(await page.locator('.r3[data-pano]').count(), 0);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}

const fallback = await chromium.launch({ executablePath, args: ['--disable-webgl'] });
try {
  const page = await fallback.newPage();
  page.on('pageerror', err => errors.push(err.message));
  await page.goto(base + '/?replay=1#/builder');
  await page.locator('[data-preview=diagram] [data-keepout]').first().waitFor();
  await page.getByRole('button', { name: /^Zoom Camera B on the hand/ }).click();
  await page.locator('[data-preview=diagram]').getByText(/2190 px/).waitFor();
  await page.getByRole('tab', { name: '3D room' }).click();
  await page.getByText('3D preview needs WebGL 2').waitFor();
  await page.getByRole('tab', { name: 'Camera view' }).click();
  await page.locator('[data-preview=diagram]').getByText(/2190 px/).waitFor();
  assert.deepEqual(errors, []);
} finally {
  await fallback.close();
}
console.log('Passed lens, fix, clean view, hall panoramas and WebGL fallback.');
