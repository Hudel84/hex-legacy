// v0.26 animated spell impacts (existing sheets in vfx/anim): casts fireball, meteor, slow, blessing, healing rain,
// thunderstorm one after another and takes a screenshot while each animation plays.
// Usage: node tools/browser/spell_anim.mjs "http://localhost:4174/?test"  → /tmp/shots/anim_<spell>.png
import puppeteer from 'puppeteer-core';
const url = process.argv[2] ?? 'http://localhost:4174/?test';
const SP = (process.argv[3] ?? 'fireball,meteor,slow,blessing,healingRain,thunderstorm,poisonSpores,deathCloud').split(',');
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
await ev((sp) => {
  const r = hexRun(); r.spells = sp.map((id) => ({ id, level: 3 }));
  const node = r.map.find((n) => n.floor === 0); r.currentNode = node.id;
  const cfg = hexDebug.battleConfig(node, hexDebug.buildEnemy(node));
  cfg.setup.player.hero.knowledge = 40; cfg.setup.player.hero.power = 1;
  cfg.setup.enemy.army.forEach((a) => { a.count *= 8; });
  game.scene.getScene('Map').scene.start('Battle', { config: cfg });
}, SP);
for (let i = 0; i < 60 && !(await ev(() => game.scene.getScene('Battle')?.inputOpen)); i++) await sleep(500);
const loaded = await ev(() => game.textures.getTextureKeys().filter((k) => k.startsWith('vfx_anim')));
console.log('sheets loaded', loaded.join(','));
for (const id of SP) {
  for (let i = 0; i < 30; i++) {
    const ok = await ev(() => { const sc = game.scene.getScene('Battle'); return sc.inputOpen && sc.battle.active?.side === 'player'; });
    if (ok) break; await sleep(500);
  }
  const res = await ev((id) => {
    const sc = game.scene.getScene('Battle'); const b = sc.battle; b.castThisRound.player = false; b.castsDone.player = 0;
    const t = b.spellTargets('player', id); if (!t.length) return 'no target';
    void sc.castSpell(id, b.castsWithoutTarget('player', id) ? undefined : t[0]); return 'cast';
  }, id);
  await sleep(Number(process.env.SHOT_MS ?? 550)); await page.screenshot({ path: `/tmp/shots/anim_${id}.png` });
  console.log(id, res); await sleep(2500);
}
console.log('errors', errors.join('\n') || 'none');
await browser.close();
