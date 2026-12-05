// v0.24: screenshots of the main screens in one language (fonts, line breaks, text length).
// Usage: node lang_shots.mjs <lang> [textSize 0-2] [prefix]  -> /tmp/shots/lang_<lang>_*.png
import puppeteer from 'puppeteer-core';
const lang = process.argv[2] ?? 'zh', ts = Number(process.argv[3] ?? 0), pre = process.argv[4] ?? `lang_${lang}${ts ? '_t' + ts : ''}`;
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage(); await page.setViewport({ width: 1280, height: 720 });
const errors = []; let fontBytes = 0, fontFiles = 0;
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('response', async (r) => { if (/\.woff2?$/.test(r.url())) { fontFiles++; try { fontBytes += (await r.buffer()).length; } catch { /* */ } } });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await page.evaluateOnNewDocument((l, t) => localStorage.setItem('hexlegacy.settings.v1', JSON.stringify({ lang: l, textSize: t })), lang, ts);
await page.goto('http://localhost:4174/?test', { waitUntil: 'load' }); await sleep(4000);
const shot = (n) => page.screenshot({ path: `/tmp/shots/${pre}_${n}.png` });
await shot('title');
await page.evaluate(() => game.scene.getScene('Title').scene.launch('Modal', { kind: 'settings' })); await sleep(1200); await shot('settings');
await page.evaluate(() => game.scene.getScene('Modal').scene.stop()); await sleep(300);
const extra = process.env.SCENES ? process.env.SCENES.split(',') : [];
for (const s of extra) { await page.evaluate((s) => game.scene.getScene('Title').scene.start(s), s); await sleep(3000); await shot(s); }
console.log(`${lang}: fonts ${fontFiles} files, ${(fontBytes / 1024).toFixed(0)} KB; errors: ${errors.join(' ; ') || 'none'}`);
await browser.close();
