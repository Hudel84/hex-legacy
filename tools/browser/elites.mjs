// Look of single units in battle (v0.22.2: rune sentinel facing, magma salamander standing on its hexes, Void God).
// Usage: node tools/browser/elites.mjs "http://localhost:4174/?test" [unitId,unitId,…] [name]  → /tmp/shots/elites_<name>.png
import puppeteer from 'puppeteer-core';
const url = process.argv[2] ?? 'http://localhost:4174/?test';
const ids = (process.argv[3] ?? 'elite_rune_sentinel,elite_magma_salamander').split(',');
const name = process.argv[4] ?? 'look';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage(); await page.setViewport({ width: 1600, height: 900 });
const errors = []; page.on('pageerror', (e) => errors.push(e.message));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ev = (f, a) => page.evaluate(f, a);
await page.goto(url, { waitUntil: 'load' }); await sleep(2500);
await ev(() => { localStorage.clear(); localStorage.setItem('hexlegacy.settings.v1', JSON.stringify({ lang: 'de', tactics: false })); });
await page.reload({ waitUntil: 'load' }); await sleep(3000);
await ev(() => game.scene.getScene('Title').scene.start('HeroSelect')); await sleep(2000);
await ev(() => { const s = game.scene.getScene('HeroSelect'); s.selected = 'human_hero_knight_commander'; s.start(); }); await sleep(2500);
for (let i = 0; i < 20 && !(await ev(() => game.scene.getScenes(true).length)); i++) await sleep(500);
await ev((ids) => {
  const r = hexRun(); hexDebug.advanceAct(); hexDebug.advanceAct();
  const node = r.map.find((n) => n.type === 'elite') ?? r.map[3]; r.currentNode = node.id;
  const cfg = hexDebug.battleConfig(node, { army: ids.map((id) => ({ id, count: 1, act: 3 })), hero: { atk: 1, def: 1 } });
  game.scene.getScenes(true)[0].scene.start('Battle', { config: cfg });
}, ids);
for (let i = 0; i < 40 && !(await ev(() => game.scene.getScene('Battle')?.inputOpen)); i++) await sleep(500);
await sleep(800);
await page.screenshot({ path: `/tmp/shots/elites_${name}.png` });
console.log('errors', errors.join('\n') || 'none');
await browser.close();
