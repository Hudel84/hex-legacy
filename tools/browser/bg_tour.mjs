// v0.24.2: one battle per background (zoomed from the bottom edge, back grid rows faded) -> /tmp/shots/bg_<key>.png
import puppeteer from 'puppeteer-core';
const BGS = ['bg_act1_meadows', 'bg_act1_autumn_forest', 'bg_act1_rocky_coast', 'bg_act2_graveyard', 'bg_act2_snowy_pass',
  'bg_act2_swamp_ruins', 'bg_act3_crystal_cavern', 'bg_act3_demon_wasteland', 'bg_act3_volcanic'];
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage(); await page.setViewport({ width: 1280, height: 720 });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ev = (f, a) => page.evaluate(f, a);
await page.evaluateOnNewDocument(() => { localStorage.clear(); localStorage.setItem('hexlegacy.settings.v1', JSON.stringify({ lang: 'de', textSize: 0, tactics: false })); });
await page.goto('http://localhost:4174/?test', { waitUntil: 'load' }); await sleep(4000);
await ev(() => game.scene.getScene('Title').scene.start('HeroSelect')); await sleep(2500);
await ev(() => { const s = game.scene.getScene('HeroSelect'); s.selected = 'human_hero_knight_commander'; s.start(); }); await sleep(3500);
if ((await ev(() => game.scene.getScenes(true).map((s) => s.scene.key).join(','))).includes('Talent')) { await ev(() => { const sc = game.scene.getScene('Talent'); sc.children.list.find((o) => o.input?.enabled && o.list).emit('pointerup'); }); await sleep(2500); }
await ev(() => { const sc = game.scene.getScene('Map'); const r = hexRun(); sc.travel(r.map.filter((x) => x.floor === 0)[0]); }); await sleep(5000);
for (const bg of BGS) {
  await ev((bg) => { const sc = game.scene.getScene('Battle'); sc.scene.restart({ config: { ...sc.cfg, background: bg } }); }, bg);
  await sleep(4500);
  const vid = await ev(() => { const sc = game.scene.getScene('Battle'); const v = sc.children.list.find((o) => o.type === 'Video'); return v ? `video alpha ${v.alpha.toFixed(2)} ${Math.round(v.displayWidth)}x${Math.round(v.displayHeight)}` : 'no video'; });
  await page.screenshot({ path: `/tmp/shots/bg_${bg}.png` });
  console.log(bg, vid);
}
console.log('errors:', errors.join(' ; ') || 'none');
await browser.close();
