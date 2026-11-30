// Reload in the middle of a battle (v0.22.3, tester exploit): "Continue" must start the same battle again, not skip it.
// Also: a won battle clears it, and the final battle comes back too.
// Usage: node tools/browser/reloadbattle.mjs "http://localhost:4174/?test"
import puppeteer from 'puppeteer-core';
const url = process.argv[2] ?? 'http://localhost:4174/?test';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage(); await page.setViewport({ width: 1600, height: 900 });
const errors = []; page.on('pageerror', (e) => errors.push(e.message));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ev = (f, a) => page.evaluate(f, a);
const scenes = () => ev(() => game.scene.getScenes(true).map((s) => s.scene.key).join(','));
const until = async (f, ms = 30000) => { for (let t = 0; t < ms; t += 400) { if (await ev(f)) return true; await sleep(400); } return false; };
const enemies = () => ev(() => game.scene.getScene('Battle').battle.stacks.filter((s) => s.side === 'enemy').map((s) => `${s.def.id}×${s.count}`).join(' '));
const cont = async () => { // reload, then "Continue" in the main menu
  await page.reload({ waitUntil: 'load' });
  await until(() => game.scene.isActive('Title'));
  await sleep(1200);
  await ev(() => { const t = game.scene.getScene('Title'); t.buttons.find((b) => b.key === 'title.continue').btn.emit('pointerup'); });
  await sleep(2500);
};
await page.goto(url, { waitUntil: 'load' }); await sleep(2500);
await ev(() => { localStorage.clear(); localStorage.setItem('hexlegacy.settings.v1', JSON.stringify({ lang: 'de', tactics: false })); });
await page.reload({ waitUntil: 'load' }); await sleep(3000);
await ev(() => game.scene.getScene('Title').scene.start('HeroSelect')); await sleep(2000);
await ev(() => { const s = game.scene.getScene('HeroSelect'); s.selected = 'human_hero_knight_commander'; s.start(); }); await sleep(2500);
for (let i = 0; i < 20; i++) { const k = await scenes(); if (k.includes('Map') && !k.includes('Talent')) break; if (k.includes('Talent')) await ev(() => { const sc = game.scene.getScene('Talent'); sc.children.list.find((o) => o.type === 'Container' && o.listenerCount('pointerup') > 0)?.emit('pointerup'); }); await sleep(1500); }
await sleep(1000);
// 1) normal battle: travel, a few turns, reload, continue
await ev(() => { const r = hexRun(); game.scene.getScene('Map').travel(r.map.find((n) => n.floor === 0 && n.type === 'battle') ?? r.map.find((n) => n.floor === 0)); });
await until(() => game.scene.getScene('Battle')?.inputOpen);
const before = await enemies();
const node = await ev(() => hexRun().currentNode);
await ev(() => game.scene.getScene('Battle').toggleAuto()); await sleep(5000);
console.log('battle 1 before reload:', before, '| pending', await ev(() => JSON.stringify(hexRun().pendingNode?.kind)));
await cont();
console.log('after continue: scenes', await scenes());
await until(() => game.scene.getScene('Battle')?.inputOpen);
const after = await enemies();
console.log('same battle again:', after === before, after, '| node', node, '→', await ev(() => hexRun().currentNode), '| round', await ev(() => game.scene.getScene('Battle').battle.round));
// 2) win it (debug: enemies die) → reward clears the open battle
await ev(() => { const sc = game.scene.getScene('Battle'); for (const s of sc.battle.stacks) if (s.side === 'enemy') s.count = 0; sc.toggleAuto(); });
await until(() => game.scene.isActive('Reward') || (game.scene.getScene('Battle').children.list.some((o) => o.type === 'Container' && o.list?.some?.((c) => c.text === 'Weiter'))), 40000);
await ev(() => { const b = game.scene.getScene('Battle'); if (game.scene.isActive('Battle')) b.scene.start('Reward', { config: b.cfg, rank: 'B' }); });
await until(() => game.scene.isActive('Reward')); await sleep(800);
console.log('won: pending cleared', !(await ev(() => hexRun().pendingNode)));
await cont();
console.log('continue after the win: scenes', await scenes());
// 3) final battle via the real act screen: start it, reload, continue
await ev(() => { hexDebug.advanceAct(); hexDebug.advanceAct(); const r = hexRun(); r.currentNode = r.map[r.map.length - 1].id; game.scene.getScenes(true)[0].scene.start('Act', { final: true }); });
await until(() => game.scene.isActive('Act')); await sleep(2500);
await ev(() => game.scene.getScene('Act').children.list.filter((o) => o.listenerCount?.('pointerup') > 0).pop().emit('pointerup'));
await until(() => game.scene.getScene('Battle')?.inputOpen); await sleep(500);
console.log('final started: pending', await ev(() => hexRun().pendingNode?.kind));
await cont();
await until(() => game.scene.getScene('Battle')?.inputOpen);
console.log('final again after reload:', await ev(() => game.scene.getScene('Battle').battle.stacks.some((s) => s.def.id === 'boss_final_void_god')), '| scenes', await scenes());
console.log('errors', errors.join('\n') || 'none');
await browser.close();
