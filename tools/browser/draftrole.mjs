// v0.21.2: unit group (role) pill on the draft and replace cards after a battle, role in the shop's hire hint
import puppeteer from 'puppeteer-core';
const url = process.argv[2] ?? 'http://localhost:4174/?test';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage(); await page.setViewport({ width: 1280, height: 720 });
const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ev = (f, a) => page.evaluate(f, a);
await page.goto(url, { waitUntil: 'load' }); await sleep(2500);
await ev(() => { localStorage.clear(); localStorage.setItem('hexlegacy.settings.v1', JSON.stringify({ lang: 'de' })); });
await page.reload({ waitUntil: 'load' }); await sleep(3000);
await ev(() => game.scene.getScene('Title').scene.start('HeroSelect')); await sleep(2000);
await ev(() => { const s = game.scene.getScene('HeroSelect'); s.selected = 'human_hero_knight_commander'; s.start(); }); await sleep(2500);
await ev(() => { const sc = game.scene.getScene('Talent'); if (sc?.sys.isActive()) sc.children.list.find((o) => o.type === 'Container' && o.listenerCount('pointerup') > 0).emit('pointerup'); }); await sleep(2500);
await ev(() => {
  const r = hexRun(); r.army.push({ unitId: 'human_t3_swordsman', alloc: 50, level: 0, ups: [] });
  const n = r.map.find((x) => x.floor === 0); r.currentNode = n.id;
  const cfg = hexDebug.battleConfig(n, hexDebug.buildEnemy(n)); cfg.reward.xp = 0;
  game.scene.getScene('Map').scene.start('Reward', { config: cfg });
  setTimeout(() => { const rs = game.scene.getScene('Reward'); rs.draft = ['human_t1_spearman', 'neutral_t2_harpy' in {} ? '' : 'human_t2_crossbowman', 'human_t4_cleric']; rs.showDraft(); }, 600);
});
await sleep(2500);
await page.screenshot({ path: '/tmp/shots/draft_roles.png' });
await ev(() => game.scene.getScene('Reward').replace('human_t4_cleric')); await sleep(1200);
await page.screenshot({ path: '/tmp/shots/draft_replace.png' });
await ev(() => { for (const sc of game.scene.getScenes(true)) sc.scene.stop(); game.scene.start('Node', { kind: 'shop' }); }); await sleep(2500);
await page.screenshot({ path: '/tmp/shots/shop_roles.png' });
console.log('errors', errors.join(' ; ') || 'none');
await browser.close();
