// v0.26: the six people's elementals of the Summoning talent with their own artwork (Freebeat, 10.12.).
// Starts one battle per elemental (summon at tier 3), screenshot of the field + unit card. → /tmp/shots/el_<x>.png
import puppeteer from 'puppeteer-core';
const url = process.argv[2] ?? 'http://localhost:4174/?test';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage(); await page.setViewport({ width: 1600, height: 900 });
const errors = []; page.on('pageerror', (e) => errors.push(e.message));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ev = (f, a) => page.evaluate(f, a);
await page.goto(url, { waitUntil: 'load' }); await sleep(2500);
await ev(() => { localStorage.clear(); localStorage.setItem('hexlegacy.settings.v1', JSON.stringify({ lang: 'de', tactics: false })); });
await page.reload({ waitUntil: 'load' }); await sleep(3500);
await ev(() => game.scene.getScene('Title').scene.start('HeroSelect')); await sleep(2000);
await ev(() => { const s = game.scene.getScene('HeroSelect'); s.selected = 'human_hero_knight_commander'; s.start(); }); await sleep(2500);
for (let i = 0; i < 20; i++) { const k = await ev(() => game.scene.getScenes(true).map((s) => s.scene.key).join(',')); if (k.includes('Map') && !k.includes('Talent')) break; if (k.includes('Talent')) await ev(() => { const sc = game.scene.getScene('Talent'); sc.children.list.find((o) => o.type === 'Container' && o.listenerCount('pointerup') > 0)?.emit('pointerup'); }); await sleep(1500); }
for (const el of ['light', 'nature', 'earth', 'shadow', 'storm', 'fire']) {
  await ev((el) => {
    const r = hexRun(); const node = r.map.find((n) => n.floor === 0); r.currentNode = node.id;
    const cfg = hexDebug.battleConfig(node, hexDebug.buildEnemy(node));
    cfg.setup.player.hero.summon = { id: `summon_${el}_elemental`, count: 6, tier: 3 };
    game.scene.getScenes(true).forEach((s) => { if (s.scene.key !== 'Battle') s.scene.stop(); });
    game.scene.getScene('Battle').scene.start('Battle', { config: cfg });
  }, el);
  await sleep(1500);
  for (let i = 0; i < 40 && !(await ev(() => game.scene.getScene('Battle')?.inputOpen)); i++) await sleep(500);
  await sleep(1200);
  const info = await ev(() => { const sc = game.scene.getScene('Battle'); const st = sc.battle.stacks.find((s) => s.summonRounds !== undefined);
    if (!st) return 'no summon'; const [x, y] = window.__hexXY(st.pos.col, st.pos.row); sc.onRightClick(x, y); return `${st.def.id} T${st.def.tier} x${st.count}`; });
  await sleep(1200); await page.screenshot({ path: `/tmp/shots/el_${el}.png` });
  console.log(el, info);
  await ev(() => game.scene.getScene('Battle').input.keyboard.emit('keydown-ESC', {})); await sleep(400);
}
console.log('errors', errors.join('\n') || 'none');
await browser.close();
