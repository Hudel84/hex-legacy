// Shop on a phone (v0.22): first tap on a card = details only, second tap = buy; tapping elsewhere closes the details.
// Usage: node tools/browser/shop_touch.mjs "http://localhost:4174/?test"  → /tmp/shots/shop_touch_*.png
// (based on shop.mjs: graphical page with 4 items, 2 artifacts, 2 consumables; hover = comparison with the equipped item;
// buy, refresh (25, 50, …), sell from the backpack; large text; touch (first tap = details, second = buy).
// Usage: node tools/browser/shop.mjs "http://localhost:4174/?test" [act] [textSize 0-2]  → /tmp/shots/shop_*.png
import puppeteer from 'puppeteer-core';
const url = process.argv[2] ?? 'http://localhost:4174/?test';
const act = Number(process.argv[3] ?? 1);
const textSize = Number(process.argv[4] ?? 0);
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage(); await page.setViewport({ width: 844, height: 390, isMobile: true, hasTouch: true, deviceScaleFactor: 2, isLandscape: true });
const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ev = (f, a) => page.evaluate(f, a);
const toPage = (x, y) => ev(([x, y]) => { const c = game.canvas.getBoundingClientRect(); return [c.left + x * c.width / 1920, c.top + y * c.height / 1080]; }, [x, y]);
const card = (row, i) => [1160 + (i - 1.5) * 350, row === 0 ? 375 : 735];
const stock = () => ev(() => { const s = game.scene.getScene('Node').stock; return JSON.stringify({ items: s.items.map((x) => x?.id ?? null), arts: s.arts, cons: s.cons }); });
await page.goto(url, { waitUntil: 'load' }); await sleep(2500);
await ev((ts) => { localStorage.clear(); localStorage.setItem('hexlegacy.settings.v1', JSON.stringify({ lang: 'de', textSize: ts })); }, textSize);
await page.reload({ waitUntil: 'load' }); await sleep(3000);
await ev(() => game.scene.getScene('Title').scene.start('HeroSelect')); await sleep(2000);
await ev(() => { const s = game.scene.getScene('HeroSelect'); s.selected = 'human_hero_knight_commander'; s.start(); }); await sleep(2500);
for (let i = 0; i < 20 && !(await ev(() => game.scene.getScenes(true).length)); i++) await sleep(500);
await ev((act) => {
  const r = hexRun(); for (let a = 1; a < act; a++) hexDebug.advanceAct();
  r.gold = 900;
  // something equipped (weapon + one ring) and two things in the backpack
  const ids = Object.keys(hexItems);
  const find = (slot, rar) => ids.find((id) => hexItems[id].slot === slot && hexItems[id].rarity === rar);
  r.equip = { weapon: { uid: 9001, id: find('weapon', 'uncommon') }, ring1: { uid: 9002, id: find('ring', 'common') } };
  r.bag = [{ uid: 9003, id: find('chest', 'common') }, { uid: 9004, id: find('boots', 'rare'), bonus: { key: 'atk', v: 1 } }];
  r.currentNode = r.map.find((n) => n.floor === 7).id;
  game.scene.getScenes(true)[0].scene.start('Node', { kind: 'shop' });
}, act);
await sleep(3000);
// touch: first tap = details only, second tap = buy
{
  const idx = await ev(() => game.scene.getScene('Node').stock.cons.findIndex((x) => x)); const before = await ev(() => hexRun().gold);
  const [x, y] = await toPage(...card(1, 2 + idx));
  await page.touchscreen.tap(x, y); await sleep(600);
  console.log('touch tap 1: tip', await ev(() => !!game.scene.getScene('Node').tip), 'gold', before, '→', await ev(() => hexRun().gold));
  await page.screenshot({ path: `/tmp/shots/shop_touch_tap1.png` });
  await page.touchscreen.tap(x, y); await sleep(600);
  console.log('touch tap 2: gold', await ev(() => hexRun().gold), 'belt', await ev(() => JSON.stringify(hexRun().belt)));
}
{ await page.touchscreen.tap(100, 30); await sleep(500); console.log('tap elsewhere: tip closed', !(await ev(() => !!game.scene.getScene('Node').tip))); }
await page.screenshot({ path: '/tmp/shots/shop_touch_end.png' });
console.log('errors', errors.join('\n') || 'none');
await browser.close();
