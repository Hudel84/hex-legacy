// v0.26 (Ben 07.12.): (1) Summoning talent brings the people's elemental (Pact Maker: hellfire elementals, tinted);
// (2) tank abilities taunt: the ghost's Haunting taunts the enemies, taunted enemies can only target the ghost;
// (3) bosses resist control (the act-2 boss is offered no Fear/Confusion/Roots target) and show "Unshakable" in the unit card.
// Usage: node tools/browser/v026.mjs "http://localhost:4174/?test"  → /tmp/shots/v026_*.png
import puppeteer from 'puppeteer-core';
const url = process.argv[2] ?? 'http://localhost:4174/?test';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage(); await page.setViewport({ width: 1600, height: 900 });
const errors = []; page.on('pageerror', (e) => errors.push(e.message));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ev = (f, a) => page.evaluate(f, a);
const inBattle = async () => { for (let i = 0; i < 60 && !(await ev(() => game.scene.getScene('Battle')?.inputOpen)); i++) await sleep(500); };
await page.goto(url, { waitUntil: 'load' }); await sleep(2500);
await ev(() => { localStorage.clear(); localStorage.setItem('hexlegacy.settings.v1', JSON.stringify({ lang: 'de', tactics: false }));
  localStorage.setItem('hexlegacy.meta.v1', JSON.stringify({ version: 2, res: {}, buildings: { tavern: 6 }, runs: 3, wins: 0, bestFloor: 5 })); });
await page.reload({ waitUntil: 'load' }); await sleep(3500);
await ev(() => game.scene.getScene('Title').scene.start('HeroSelect')); await sleep(2000);
await ev(() => { const s = game.scene.getScene('HeroSelect'); s.selected = 'demon_hero_pact_maker'; s.start(); }); await sleep(2500);
for (let i = 0; i < 20; i++) {
  const k = await ev(() => game.scene.getScenes(true).map((s) => s.scene.key).join(','));
  if (k.includes('Map') && !k.includes('Talent')) break;
  if (k.includes('Talent')) await ev(() => { const sc = game.scene.getScene('Talent'); sc.children.list.find((o) => o.type === 'Container' && o.listenerCount('pointerup') > 0)?.emit('pointerup'); });
  await sleep(1500);
}
// (1) first battle: the summon joins in round 1
await ev(() => { const r = hexRun(); game.scene.getScene('Map').travel(r.map.find((n) => n.floor === 0)); });
await inBattle(); await sleep(1500);
const summ = await ev(() => game.scene.getScene('Battle').battle.stacks.filter((s) => s.summonRounds !== undefined).map((s) => `${s.def.id} T${s.def.tier} x${s.count} hp${s.def.hp}`));
console.log('summons', JSON.stringify(summ));
await page.screenshot({ path: '/tmp/shots/v026_summon.png' });
// unit card of the elemental
await ev(() => { const sc = game.scene.getScene('Battle'); const st = sc.battle.stacks.find((s) => s.summonRounds !== undefined); if (st) { const [x, y] = window.__hexXY(st.pos.col, st.pos.row); sc.onRightClick(x, y); } });
await sleep(1200); await page.screenshot({ path: '/tmp/shots/v026_summon_card.png' });
await ev(() => game.scene.getScene('Battle').input.keyboard.emit('keydown-ESC', {})); await sleep(500);

// (2) + (3): ghost, crossbowmen and shield guard against the act-2 boss with escort
await ev(() => {
  const r = hexRun(); hexDebug.advanceAct();
  r.army = [{ unitId: 'undead_t3_ghost', alloc: 1, level: 0 }, { unitId: 'human_t2_crossbowman', alloc: 1, level: 0 }, { unitId: 'dwarf_t4_shieldwall_guard', alloc: 1, level: 0 }];
  r.spells = [{ id: 'fear', level: 2 }, { id: 'confusion', level: 2 }, { id: 'entanglingRoots', level: 2 }];
  const node = r.map.find((n) => n.type === 'boss'); r.currentNode = node.id;
  const cfg = hexDebug.battleConfig(node, hexDebug.buildEnemy(node));
  cfg.setup.player.army.forEach((a) => { a.count = Math.round(1200 / a.def.cost); });   // a strong army, the test needs time
  game.scene.getScenes(true).forEach((s) => { if (s.scene.key !== 'Battle') s.scene.stop(); });
  game.scene.getScene('Battle').scene.start('Battle', { config: cfg });
});
await sleep(1500); await inBattle(); await sleep(800);
const boss = await ev(() => {
  const b = game.scene.getScene('Battle').battle;
  const bs = b.stacks.find((s) => s.def.id.startsWith('boss_'));
  return { boss: bs.def.id, hp: bs.def.hp, fear: b.spellTargets('player', 'fear').includes(bs.uid), confusion: b.spellTargets('player', 'confusion').includes(bs.uid), roots: b.spellTargets('player', 'entanglingRoots').includes(bs.uid), taunt: b.immune(bs, 'taunt'), slow: b.immune(bs, 'slow') };
});
console.log('boss', JSON.stringify(boss));
await ev(() => { const sc = game.scene.getScene('Battle'); const bs = sc.battle.stacks.find((s) => s.def.id.startsWith('boss_')); const [x, y] = window.__hexXY(bs.pos.col, bs.pos.row); sc.onRightClick(x, y); });
await sleep(1200); await page.screenshot({ path: '/tmp/shots/v026_boss_card.png' });
await ev(() => game.scene.getScene('Battle').input.keyboard.emit('keydown-ESC', {})); await sleep(500);
// play until the ghost is active and an enemy is within 3 hexes, then Haunting via the A key
let taunted = null; const seen = [];
for (let k = 0; k < 60 && !taunted; k++) {
  const st = await ev(() => {
    const sc = game.scene.getScene('Battle'); const b = sc.battle; const s = b.active;
    if (!sc.inputOpen || !s) return 'wait';
    if (s.def.id === 'undead_t3_ghost' && b.abilityTargets(s).length && b.enemiesOf(s).some((e) => b.sdist(s, e) <= 3)) return 'ghost';
    if (s.side === 'player') { void sc.playerAction(b.decide()); return 'played'; }
    return 'enemy';
  });
  seen.push(st);
  if (st === 'ghost') {
    await page.keyboard.press('a'); await sleep(2500);
    taunted = await ev(() => { const b = game.scene.getScene('Battle').battle; return b.stacks.filter((s) => s.side === 'enemy' && s.statuses.some((x) => x.id === 'taunt')).map((s) => s.def.id); });
    await page.screenshot({ path: '/tmp/shots/v026_haunt.png' });
  } else await sleep(900);
}
console.log('taunted by the ghost', JSON.stringify(taunted), seen.join(' '));
// enemy turns: every attack of a taunted enemy that could reach the ghost must hit the ghost
const atk = await ev(async () => {
  const sc = game.scene.getScene('Battle'); const b = sc.battle; const out = [];
  const orig = b.act.bind(b);
  b.act = (a) => { const s = b.active; const tb = b.tauntedBy(s); if (tb && (a.type === 'melee' || a.type === 'shoot')) out.push(`${s.def.id}->${b.stack(a.target).def.id} (taunter ${tb.def.id})`); return orig(a); };
  window.__atk = out; return true;
});
for (let k = 0; k < 16; k++) {
  await ev(() => { const sc = game.scene.getScene('Battle'); const b = sc.battle; const s = b.active; if (sc.inputOpen && s?.side === 'player') void sc.playerAction({ type: 'defend' }); });
  await sleep(900);
}
console.log('attacks while taunted', JSON.stringify(await ev(() => window.__atk)));
await page.screenshot({ path: '/tmp/shots/v026_after.png' });
console.log('errors', errors.join('\n') || 'none');
await browser.close();
