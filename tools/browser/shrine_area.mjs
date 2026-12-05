// v0.25.0 (Ben 05.12.): shrine = spell upgrades only (1 free + 2 paid), area spells on an empty hex.
// Usage: LANG_GAME=de node shrine_area.mjs  -> /tmp/shots/shrine_*.png, /tmp/shots/area_*.png
import puppeteer from 'puppeteer-core';
const LANG = process.env.LANG_GAME || 'de';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage(); await page.setViewport({ width: 1280, height: 720 });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message + ' | ' + (e.stack || '').split('\n').slice(0, 4).join(' | ')));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ev = (f, a) => page.evaluate(f, a);
const keys = () => ev(() => game.scene.getScenes(true).map((s) => s.scene.key).join(','));
await page.evaluateOnNewDocument((l) => { localStorage.clear(); localStorage.setItem('hexlegacy.settings.v1', JSON.stringify({ lang: l, textSize: 0 })); }, LANG);
await page.goto('http://localhost:4174/?test', { waitUntil: 'load' }); await sleep(4000);
await ev(() => game.scene.getScene('Title').scene.start('HeroSelect')); await sleep(2500);
await ev(() => { const s = game.scene.getScene('HeroSelect'); s.selected = 'human_hero_knight_commander'; s.start(); }); await sleep(3500);
if ((await keys()).includes('Talent')) { await ev(() => { const sc = game.scene.getScene('Talent'); sc.children.list.find((o) => o.input?.enabled && o.list).emit('pointerup'); }); await sleep(2500); }

// ---------- shrine ----------
const spells = () => ev(() => JSON.stringify(hexRun().spells) + ' gold ' + hexRun().gold + ' used ' + hexRun().pendingNode?.shrine);
const rows = () => ev(() => { const sc = game.scene.getScene('Node'); return sc.box.list.filter((o) => o.type === 'Container' && o.input?.enabled); });
const clickRow = (i) => ev((i) => { const sc = game.scene.getScene('Node'); sc.box.list.filter((o) => o.type === 'Container' && o.input?.enabled)[i].emit('pointerup'); }, i);
await ev(() => {
  const r = hexRun(); r.gold = 150;
  r.spells = [{ id: 'fireball', level: 1 }, { id: 'holyHeal', level: 2 }, { id: 'smite', level: 1 }];
  r.currentNode = r.map.find((n) => n.floor === 3).id;
  r.pendingNode = { node: r.currentNode, kind: 'shrine' };
  game.scene.getScenes(true)[0].scene.start('Node', { kind: 'shrine' });
});
await sleep(3000);
console.log('shrine start', await spells());
await page.screenshot({ path: `/tmp/shots/shrine_1_${LANG}.png` });
await clickRow(0); await sleep(800);             // free: fireball 1 -> 2
console.log('after free', await spells());
await page.screenshot({ path: `/tmp/shots/shrine_2_${LANG}.png` });
await clickRow(0); await sleep(800);             // paid: fireball 2 -> 3
console.log('after paid 1', await spells());
await page.screenshot({ path: `/tmp/shots/shrine_3_${LANG}.png` });
await clickRow(0); await sleep(800);             // paid 2 (if affordable)
console.log('after paid 2', await spells());
await page.screenshot({ path: `/tmp/shots/shrine_4_${LANG}.png` });
// no upgradable spell -> free new spell
await ev(() => {
  const r = hexRun(); r.spells = []; r.pendingNode = { node: r.currentNode, kind: 'shrine' };
  game.scene.getScene('Node').scene.restart({ kind: 'shrine' });
});
await sleep(2500);
await page.screenshot({ path: `/tmp/shots/shrine_5_learn_${LANG}.png` });
await clickRow(0); await sleep(800);
console.log('after learn', await spells());

// ---------- area spell on an empty hex ----------
await ev(() => {
  const r = hexRun(); r.spells = [{ id: 'fireball', level: 2 }, { id: 'meteor', level: 1 }]; r.power = 6; r.knowledge = 20;
  delete r.pendingNode;
  const sc = game.scene.getScene('Node'); sc.scene.start('Map');
}); await sleep(3000);
await ev(() => { const sc = game.scene.getScene('Map'); const r = hexRun(); delete r.currentNode; sc.travel(r.map.find((x) => x.floor === 0 && x.type === 'battle')); }); await sleep(5000);
console.log('scenes', await keys());
await ev(() => game.scene.getScene('Battle').input.keyboard.emit('keydown-ENTER')); await sleep(2500);
for (let i = 0; i < 20 && !(await ev(() => game.scene.getScene('Battle').inputOpen)); i++) await sleep(500);
// find a free hex next to an enemy (scan the canvas in game coordinates)
const spot = await ev(() => {
  const sc = game.scene.getScene('Battle'); sc.chooseSpell('fireball');
  let best = null;
  for (let y = 330; y < 1060; y += 12) for (let x = 40; x < 1900; x += 12) {
    const h = sc.areaHexAt('fireball', x, y);
    if (!h) continue;
    const n = sc.battle.areaAt('player', h).length;
    if (!best || n > best.n) best = { x, y, n, h };
  }
  return best;
});
console.log('spot', JSON.stringify(spot));
const k = 1280 / 1920;
await page.mouse.move(spot.x * k, spot.y * k); await sleep(600);
console.log('info', await ev(() => game.scene.getScene('Battle').infoText.text));
await page.screenshot({ path: `/tmp/shots/area_1_hover_${LANG}.png` });
const before = await ev(() => game.scene.getScene('Battle').battle.alive.filter((s) => s.side === 'enemy').map((s) => `${s.def.id}:${s.count}/${s.hp}`).join(' '));
await page.mouse.click(spot.x * k, spot.y * k); await sleep(400);
await page.screenshot({ path: `/tmp/shots/area_2_cast_${LANG}.png` });
await sleep(3000);
const after = await ev(() => game.scene.getScene('Battle').battle.alive.filter((s) => s.side === 'enemy').map((s) => `${s.def.id}:${s.count}/${s.hp}`).join(' '));
console.log('enemies before', before); console.log('enemies after ', after);
await page.screenshot({ path: `/tmp/shots/area_3_after_${LANG}.png` });
console.log('errors:', errors.join(' ; ') || 'none');
await browser.close();
