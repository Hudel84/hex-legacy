// Elite reward (v0.22.2): the item card compares with the equipped item on hover.
// Usage: node tools/browser/elitereward.mjs "http://localhost:4174/?test"  → /tmp/shots/elitereward*.png
import puppeteer from 'puppeteer-core';
const url = process.argv[2] ?? 'http://localhost:4174/?test';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage(); await page.setViewport({ width: 1600, height: 900 });
const errors = []; page.on('pageerror', (e) => errors.push(e.message));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ev = (f, a) => page.evaluate(f, a);
const toPage = (x, y) => ev(([x, y]) => { const c = game.canvas.getBoundingClientRect(); return [c.left + x * c.width / 1920, c.top + y * c.height / 1080]; }, [x, y]);
await page.goto(url, { waitUntil: 'load' }); await sleep(2500);
await ev(() => { localStorage.clear(); localStorage.setItem('hexlegacy.settings.v1', JSON.stringify({ lang: 'de', tactics: false })); });
await page.reload({ waitUntil: 'load' }); await sleep(3000);
await ev(() => game.scene.getScene('Title').scene.start('HeroSelect')); await sleep(2000);
await ev(() => { const s = game.scene.getScene('HeroSelect'); s.selected = 'human_hero_knight_commander'; s.start(); }); await sleep(2500);
for (let i = 0; i < 20 && !(await ev(() => game.scene.getScenes(true).length)); i++) await sleep(500);
await ev(() => {
  const r = hexRun(); const ids = Object.keys(hexItems);
  // wear one item of every slot, so the reward item is compared with something
  r.equip = {};
  for (const slot of ['weapon', 'offhand', 'head', 'chest', 'boots', 'amulet']) { const id = ids.find((x) => hexItems[x].slot === slot && hexItems[x].rarity === 'uncommon'); if (id) r.equip[slot] = { uid: 8000 + Object.keys(r.equip).length, id }; }
  const rings = ids.filter((x) => hexItems[x].slot === 'ring');
  r.equip.ring1 = { uid: 8100, id: rings[0] }; r.equip.ring2 = { uid: 8101, id: rings[1] };
  const node = r.map.find((n) => n.type === 'elite'); r.currentNode = node.id;
  const cfg = hexDebug.battleConfig(node, hexDebug.buildEnemy(node));
  game.scene.getScenes(true)[0].scene.start('Reward', { config: cfg, rank: 'A' });
});
for (let i = 0; i < 30 && !(await ev(() => !!game.scene.getScene('Reward')?.layer && game.scene.isActive('Reward'))); i++) await sleep(300);
await sleep(1500);
// straight to the elite choice (artifacts + the item)
console.log('elite item', await ev(() => { const sc = game.scene.getScene('Reward'); sc.artifactChoice(); return sc.eliteItem?.id; }));
await sleep(800);
await page.screenshot({ path: '/tmp/shots/elitereward.png' });
// the item card is the right-most card
const cx = await ev(() => { const sc = game.scene.getScene('Reward'); const cards = sc.layer.list.filter((o) => o.type === 'Container' && o.input); return Math.max(...cards.map((c) => c.x)); });
const [x, y] = await toPage(cx, 590); await page.mouse.move(x, y); await sleep(600);
console.log('tip', await ev(() => game.scene.getScene('Reward').tip?.list.filter((o) => o.type === 'Text').map((o) => o.text).join(' | ').slice(0, 260)));
await page.screenshot({ path: '/tmp/shots/elitereward_hover.png' });
await page.mouse.move(5, 5); await sleep(300);
console.log('tip gone', !(await ev(() => !!game.scene.getScene('Reward').tip)));
console.log('errors', errors.join('\n') || 'none');
await browser.close();
