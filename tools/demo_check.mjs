// Checks a demo build: title, hero select, city, every act-1 enemy (art present), one battle per act-1 biome and node type, demo end.
// Usage: npx serve-like server on dist-demo, then: node tools/demo_check.mjs http://localhost:4174/?test dist-demo
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const url = process.argv[2], dist = process.argv[3];
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
await page.setViewport({ width: 1600, height: 900 });
const bad = [];
page.on('response', (r) => { if (r.status() >= 400) bad.push(`HTTP ${r.status()} ${r.url()}`); });
page.on('pageerror', (e) => bad.push('pageerror ' + e.message));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = (n) => page.screenshot({ path: `shots/${n}.png` });
await page.goto(url, { waitUntil: 'load' });
await wait(4000);
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'load' }); await wait(5000);
await shot('demo_title');
await page.evaluate(() => { game.scene.getScenes(true).forEach((s) => s.scene.stop()); game.scene.start('HeroSelect'); });
await wait(3000); await shot('demo_heroselect');
await page.evaluate(() => { game.scene.getScenes(true).forEach((s) => s.scene.stop()); game.scene.start('City'); });
await wait(3000); await shot('demo_city');
// a run: collect every enemy unit act 1 can bring
await page.evaluate(() => { game.scene.getScenes(true).forEach((s) => s.scene.stop()); game.scene.start('HeroSelect'); });
await wait(2000);
await page.evaluate(() => { game.scene.getScene('HeroSelect').start(); });
await wait(3000);
const ids = await page.evaluate(() => {
  const r = hexRun(); const set = new Set();
  for (const biome of ['meadows', 'autumn_forest', 'rocky_coast']) {
    r.biome = biome;
    for (const n of r.map) {
      if (!['battle', 'elite', 'boss'].includes(n.type)) continue;
      const groups = n.type === 'battle' ? ['bandits', 'wilds', 'goblins', 'cult', 'forest', 'undead', 'elves', 'orcs', undefined] : [undefined];
      for (const g of groups) for (let k = 0; k < 6; k++) { r.seed += 1; for (const a of hexDebug.buildEnemy(n, g).army) set.add(a.id); }
    }
  }
  r.biome = 'meadows';
  return [...set].map((id) => [id, hexUnits[id]?.sheet, hexUnits[id]?.portrait]);
});
const missing = [];
for (const [id, sheet, portrait] of ids) for (const f of [sheet, portrait]) if (f && !fs.existsSync(`${dist}/assets/${f}`)) missing.push(`${id}: ${f}`);
console.log(`enemy units act 1: ${ids.length}`);
await page.evaluate(() => { window._saved = JSON.stringify(hexRun()); });
// one real battle per act-1 biome and node type
for (const biome of ['meadows', 'autumn_forest', 'rocky_coast']) for (const type of ['battle', 'elite', 'boss']) {
  await page.evaluate((biome, type) => {
    hexDebug.setRun(JSON.parse(window._saved));
    const r = hexRun(); r.biome = biome;
    const n = r.map.find((x) => x.type === type);
    const cfg = hexDebug.battleConfig(n, hexDebug.buildEnemy(n));
    game.scene.getScenes(true).forEach((s) => s.scene.stop());
    game.scene.start('Battle', { config: cfg });
  }, biome, type);
  await wait(3500);
  if (biome === 'meadows' && type === 'boss') await shot('demo_boss');
}
// map of act 1
await page.evaluate(() => { hexDebug.setRun(JSON.parse(window._saved)); game.scene.getScenes(true).forEach((s) => s.scene.stop()); game.scene.start('Map'); });
await wait(3000);
// demo end: the reward screen after the act-1 boss
await page.evaluate(() => {
  hexDebug.setRun(JSON.parse(window._saved));
  const r = hexRun(); const n = r.map.find((x) => x.type === 'boss'); r.currentNode = n.id;
  game.scene.getScenes(true).forEach((s) => s.scene.stop());
  const s = game.scene.getScene('Reward'); s.cfg = { nodeId: n.id }; s.finish();
});
await wait(3000);
const after = await page.evaluate(() => ({ scenes: game.scene.getScenes(true).map((s) => s.scene.key), act: (() => { try { return hexRun().act; } catch { return 'no run (cleared by RunEnd)'; } })(),
  metaDemo: !!localStorage.getItem('hexlegacy.meta.v1.demo'), metaFull: !!localStorage.getItem('hexlegacy.meta.v1') }));
await shot('demo_end');
console.log(JSON.stringify(after));
console.log('missing unit files:', missing.length ? missing.join('\n') : 'none');
console.log('bad requests:', bad.length ? [...new Set(bad)].join('\n') : 'none');
await browser.close();
