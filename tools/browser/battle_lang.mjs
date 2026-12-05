// v0.24.1: switch the language in the settings during a battle (Ben 05.12.: buttons stayed, crash after the battle).
// Starts a run (German), opens a battle, switches to the next language twice via the arrow, closes the settings,
// lets the battle play on auto until the reward. Also: map side panel with 17 artifacts.
// Usage: node battle_lang.mjs  -> /tmp/shots/blang_*.png
import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage(); await page.setViewport({ width: 1280, height: 720 });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message + ' | ' + (e.stack || '').split('\n').slice(0, 4).join(' | ')));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ev = (f, a) => page.evaluate(f, a);
const keys = () => ev(() => game.scene.getScenes(true).map((s) => s.scene.key).join(','));
await page.evaluateOnNewDocument(() => { localStorage.clear(); localStorage.setItem('hexlegacy.settings.v1', JSON.stringify({ lang: 'de', textSize: 0 })); });
await page.goto('http://localhost:4174/?test', { waitUntil: 'load' }); await sleep(4000);
await ev(() => game.scene.getScene('Title').scene.start('HeroSelect')); await sleep(2500);
await ev(() => { const s = game.scene.getScene('HeroSelect'); s.selected = 'human_hero_knight_commander'; s.start(); }); await sleep(3500);
if ((await keys()).includes('Talent')) { await ev(() => { const sc = game.scene.getScene('Talent'); sc.children.list.find((o) => o.input?.enabled && o.list).emit('pointerup'); }); await sleep(2500); }
// map with many artifacts
await ev(() => { const r = hexRun(); r.artifacts = ['weaponMaster', 'shieldDrill', 'recruitment', 'veteran', 'plunder', 'tactician', 'sharpEyes', 'ironGrip', 'steadfast', 'runeArmor', 'marchingDrum', 'pathfinder', 'splitArrow', 'counterStrike', 'cavalryCharge', 'fieldMedic', 'endlessQuiver']; r.leadership = 3000; hexDebug.setRun(r); game.scene.getScene('Map').scene.restart(); }); await sleep(3000);
await page.screenshot({ path: '/tmp/shots/blang_map.png' });
await ev(() => { const sc = game.scene.getScene('Map'); const r = hexRun(); sc.travel(r.map.filter((x) => x.floor === 0)[0]); }); await sleep(5000);
if ((await keys()).includes('Battle')) {
  await ev(() => { const sc = game.scene.getScene('Battle'); sc.input.keyboard.emit('keydown-ENTER'); }); await sleep(2500);
  await page.screenshot({ path: '/tmp/shots/blang_1_de.png' });
  await ev(() => { game.scene.getScene('Battle').scene.pause(); game.scene.getScene('Battle').scene.launch('Modal', { kind: 'settings', caller: 'Battle' }); }); await sleep(1500);
  for (let i = 0; i < 2; i++) {   // de -> ru -> pl
    await ev(() => { const m = game.scene.getScene('Modal'); const walk = (o) => (o.list || []).flatMap(walk).concat(o); const all = m.children.list.flatMap(walk); all.find((o) => o.texture?.key === 'ui_arrow_right').emit('pointerup'); }); await sleep(2500);
  }
  await page.screenshot({ path: '/tmp/shots/blang_2_modal.png' });
  await ev(() => game.scene.getScene('Modal').close()); await sleep(1500);
  await page.screenshot({ path: '/tmp/shots/blang_3_after.png' });
  await ev(() => game.scene.getScene('Battle').toggleAuto()); 
  for (let i = 0; i < 60 && !(await keys()).includes('Reward'); i++) await sleep(2000);
  await sleep(2500);
  await page.screenshot({ path: '/tmp/shots/blang_4_reward.png' });
  console.log('scenes after battle:', await keys(), 'lang:', await ev(() => JSON.parse(localStorage.getItem('hexlegacy.settings.v1')).lang));
}
console.log('errors:', errors.join(' ; ') || 'none');
await browser.close();
