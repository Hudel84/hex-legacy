// v0.21.1 echo talent: lightning bolt with the storm rank-3 echo – two casts, log "… is repeated", new mana cost.
// Usage: node tools/browser/echo.mjs "http://localhost:4174/?test"  → /tmp/shots/echo_*.png
import puppeteer from 'puppeteer-core';
const url = process.argv[2] ?? 'http://localhost:4174/?test';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
await page.setViewport({ width: 1600, height: 900 });
const errors = []; page.on('pageerror', (e) => errors.push(e.message));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ev = (f, a) => page.evaluate(f, a);
await page.goto(url, { waitUntil: 'load' }); await sleep(2500);
await ev(() => { localStorage.clear(); localStorage.setItem('hexlegacy.settings.v1', JSON.stringify({ lang: 'de', tactics: false })); });
await page.reload({ waitUntil: 'load' }); await sleep(3500);
await ev(() => game.scene.getScene('Title').scene.start('HeroSelect')); await sleep(2000);
await ev(() => { const s = game.scene.getScene('HeroSelect'); s.selected = 'orc_hero_shaman'; s.start(); }); await sleep(2500);
for (let i = 0; i < 20; i++) { const k = await ev(() => game.scene.getScenes(true).map((s) => s.scene.key).join(',')); if (k.includes('Map') && !k.includes('Talent')) break; if (k.includes('Talent')) await ev(() => { const sc = game.scene.getScene('Talent'); sc.children.list.find((o) => o.type === 'Container' && o.listenerCount('pointerup') > 0)?.emit('pointerup'); }); await sleep(1500); }
await ev(() => { const r = hexRun(); r.bag = []; r.spells = [{ id: 'lightningBolt', level: 3 }]; game.scene.getScene('Map').travel(r.map.find((n) => n.floor === 0)); });
for (let i = 0; i < 60 && !(await ev(() => game.scene.getScene('Battle')?.inputOpen)); i++) await sleep(500);
const info = await ev(() => {
  const sc = game.scene.getScene('Battle'); const b = sc.battle;
  b.mods.player.stormMassEnemy = 1;
  const orig = b.cast.bind(b); b.cast = (...a) => { const r = orig(...a); window.__ev = r.map((e) => `${e.type}${e.echo ? '(echo)' : ''}:${e.target ?? e.uid ?? ''}`); return r; };
  const t = b.spellTargets('player', 'lightningBolt');
  return { cost: b.spellCost('player', 'lightningBolt'), mana: b.mana.player, targets: t.length, can: b.canCast('player'), echo: typeof b.echoFor === 'function' ? b.echoFor('player', 'lightningBolt') : 'no fn', frozen: Object.isFrozen(b.mods.player), val: b.mods.player.stormMassEnemy };
});
console.log('before', JSON.stringify(info));
await ev(() => { const sc = game.scene.getScene('Battle'); void sc.castSpell('lightningBolt', sc.battle.spellTargets('player', 'lightningBolt')[0]); });
await sleep(2200); await page.screenshot({ path: '/tmp/shots/echo_cast.png' });
await sleep(6000);
console.log('after', JSON.stringify(await ev(() => { const sc = game.scene.getScene('Battle'); return { mana: sc.battle.mana.player, log: sc.logLines.slice(-6), events: window.__ev }; })));
await page.screenshot({ path: '/tmp/shots/echo_after.png' });
console.log('errors', errors.join('\n') || 'none');
await browser.close();
