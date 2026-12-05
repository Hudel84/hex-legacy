// v0.25.1 (Ben 05.12.): splash abilities (explosive bolt) on an empty hex; runesmith faces the battlefield.
// Usage: LANG_GAME=de node ability_area.mjs  -> /tmp/shots/abil_*.png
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
await ev(() => { const s = game.scene.getScene('HeroSelect'); s.selected = 'dwarf_hero_runesmith'; s.start(); }); await sleep(3500);
if ((await keys()).includes('Talent')) { await ev(() => { const sc = game.scene.getScene('Talent'); sc.children.list.find((o) => o.input?.enabled && o.list).emit('pointerup'); }); await sleep(2500); }


await ev(() => { const r = hexRun(); r.heroId = 'dwarf_hero_runesmith'; r.army[0].unitId = 'dwarf_t2_hammerer'; r.army[1].unitId = 'dwarf_t3_crossbow_veteran'; hexDebug.setRun(r); });
await ev(() => { const sc = game.scene.getScene('Map'); const r = hexRun(); sc.travel(r.map.find((x) => x.floor === 0 && x.type === 'battle')); }); await sleep(5000);
console.log('scenes', await keys());
await ev(() => game.scene.getScene('Battle').input.keyboard.emit('keydown-ENTER')); await sleep(2500);
await page.screenshot({ path: `/tmp/shots/abil_0_start_${LANG}.png` });
const k = 1280 / 1920;
let spot = null;
for (let i = 0; i < 40 && !spot; i++) {
  for (let j = 0; j < 30 && !(await ev(() => game.scene.getScene('Battle').inputOpen)); j++) await sleep(500);
  const act = await ev(() => { const sc = game.scene.getScene('Battle'); const s = sc.battle.active; return s ? s.def.id + ' cd' + s.cooldown : '-'; });
  console.log('active', act);
  if (!act.includes('crossbow_veteran')) { await ev(() => game.scene.getScene('Battle').playerAction({ type: 'defend' })); await sleep(1500); continue; }
  spot = await ev(() => {
    const sc = game.scene.getScene('Battle'); sc.abilityClicked();
    let best = null;
    for (let y = 330; y < 1060; y += 12) for (let x = 40; x < 1900; x += 12) {
      const a = sc.actionAt(x, y);
      if (!a || !a.action.at) continue;
      const n = sc.battle.abilityVictims(sc.battle.active, undefined, a.action.at).length;
      if (!best || n > best.n) best = { x, y, n, h: a.action.at };
    }
    return best;
  });
}
console.log('spot', JSON.stringify(spot));
await page.mouse.move(spot.x * k, spot.y * k); await sleep(600);
console.log('info', await ev(() => game.scene.getScene('Battle').infoText.text));
await page.screenshot({ path: `/tmp/shots/abil_1_hover_${LANG}.png` });
const en = () => ev(() => game.scene.getScene('Battle').battle.alive.filter((s) => s.side === 'enemy').map((s) => `${s.def.id}:${s.count}`).join(' '));
const before = await en();
await page.mouse.click(spot.x * k, spot.y * k); await sleep(3500);
console.log('enemies before', before); console.log('enemies after ', await en());
await page.screenshot({ path: `/tmp/shots/abil_2_after_${LANG}.png` });
console.log('errors:', errors.join(' ; ') || 'none');
await browser.close();
