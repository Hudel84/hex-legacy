// Shop (v0.22): graphical page with 4 items, 2 artifacts, 2 consumables; hover = comparison with the equipped item;
// buy, refresh (25, 50, …), sell from the backpack; large text; touch (first tap = details, second = buy).
// Usage: node tools/browser/shop.mjs "http://localhost:4174/?test" [act] [textSize 0-2]  → /tmp/shots/shop_*.png
import puppeteer from 'puppeteer-core';
const url = process.argv[2] ?? 'http://localhost:4174/?test';
const act = Number(process.argv[3] ?? 1);
const textSize = Number(process.argv[4] ?? 0);
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage(); await page.setViewport({ width: 1600, height: 900 });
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
console.log('stock', await stock(), 'gold', await ev(() => hexRun().gold));
await page.screenshot({ path: `/tmp/shots/shop_main_act${act}_ts${textSize}.png` });
// hover: each item card (compare), an artifact, a consumable
for (let i = 0; i < 4; i++) {
  const [x, y] = await toPage(...card(0, i)); await page.mouse.move(x, y); await sleep(500);
  if (i === 0 || i === 1 || i === 3) await page.screenshot({ path: `/tmp/shots/shop_hover_item${i}_ts${textSize}.png` });
  console.log('tip item', i, await ev(() => game.scene.getScene('Node').tip?.list.filter((o) => o.type === 'Text').map((o) => o.text).join(' | ').slice(0, 300)));
}
{ const [x, y] = await toPage(...card(1, 0)); await page.mouse.move(x, y); await sleep(500); await page.screenshot({ path: `/tmp/shots/shop_hover_art_ts${textSize}.png` }); }
// comparison with something worn: a weapon (weapon worn), a ring (one ring place free, then both full)
await ev(() => {
  const sc = game.scene.getScene('Node'); const ids = Object.keys(hexItems);
  sc.stock.items[1] = { uid: 9101, id: ids.find((id) => hexItems[id].slot === 'weapon' && hexItems[id].rarity === 'epic') };
  sc.stock.items[2] = { uid: 9102, id: ids.find((id) => hexItems[id].slot === 'ring' && hexItems[id].rarity === 'rare') };
  sc.shop();
}); await sleep(1500);
for (const [i, name] of [[1, 'weapon'], [2, 'ring_free']]) {
  await page.mouse.move(5, 5); await sleep(200);
  const [x, y] = await toPage(...card(0, i)); await page.mouse.move(x, y); await sleep(500);
  await page.screenshot({ path: `/tmp/shots/shop_cmp_${name}_ts${textSize}.png` });
  console.log('compare', name, await ev(() => game.scene.getScene('Node').tip?.list.filter((o) => o.type === 'Text').map((o) => o.text).join(' | ').slice(0, 200)));
}
await ev(() => { const ids = Object.keys(hexItems); hexRun().equip.ring2 = { uid: 9103, id: ids.find((id) => hexItems[id].slot === 'ring' && hexItems[id].rarity === 'uncommon') }; game.scene.getScene('Node').drawShop(); }); await sleep(500);
{ await page.mouse.move(5, 5); await sleep(200); const [x, y] = await toPage(...card(0, 2)); await page.mouse.move(x, y); await sleep(500);
  await page.screenshot({ path: `/tmp/shots/shop_cmp_ring_full_ts${textSize}.png` });
  console.log('compare ring_full', await ev(() => game.scene.getScene('Node').tip?.list.filter((o) => o.type === 'Text').map((o) => o.text).join(' | ').slice(0, 200))); }
{ const [x, y] = await toPage(...card(1, 2)); await page.mouse.move(x, y); await sleep(400); }
await page.mouse.move(5, 5); await sleep(300);
console.log('tip after leaving', await ev(() => !!game.scene.getScene('Node').tip));
// buy item 0 and artifact 0
const g0 = await ev(() => hexRun().gold);
{ const [x, y] = await toPage(...card(0, 0)); await page.mouse.click(x, y); await sleep(600); }
{ const [x, y] = await toPage(...card(1, 0)); await page.mouse.click(x, y); await sleep(600); }
console.log('bought: gold', g0, '→', await ev(() => hexRun().gold), 'artifacts', await ev(() => JSON.stringify(hexRun().artifacts ?? hexRun().perks)), 'stock', await stock());
await page.screenshot({ path: `/tmp/shots/shop_bought_ts${textSize}.png` });
// refresh twice: 25, then 50 gold
for (let k = 0; k < 2; k++) {
  const g1 = await ev(() => hexRun().gold);
  const [x, y] = await toPage(1300, 1000); await page.mouse.click(x, y); await sleep(1200);
  console.log('refresh', k + 1, 'cost', g1 - await ev(() => hexRun().gold), 'stock', await stock());
}
// sell the first backpack item
{ const b0 = await ev(() => hexRun().bag.length); const g1 = await ev(() => hexRun().gold); const [x, y] = await toPage(1160 - 730 + 90, 1000 - 6); await page.mouse.move(x, y); await sleep(400); await page.screenshot({ path: `/tmp/shots/shop_hover_bag_ts${textSize}.png` }); await page.mouse.click(x, y); await sleep(600); console.log('sold: bag', b0, '→', await ev(() => hexRun().bag.length), 'gold +', await ev(() => hexRun().gold) - g1); }
await page.screenshot({ path: `/tmp/shots/shop_end_ts${textSize}.png` });
console.log('errors', errors.join('\n') || 'none');
await browser.close();
