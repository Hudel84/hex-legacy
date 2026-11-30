// Final battle (v0.22.2): Void God with 4000 base life calls spawn or tentacles at the start of every round.
// Usage: node tools/browser/voidgod.mjs "http://localhost:4174/?test"  → /tmp/shots/voidgod_*.png
import puppeteer from 'puppeteer-core';
const url = process.argv[2] ?? 'http://localhost:4174/?test';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage(); await page.setViewport({ width: 1600, height: 900 });
const errors = []; page.on('pageerror', (e) => errors.push(e.message));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ev = (f, a) => page.evaluate(f, a);
await page.goto(url, { waitUntil: 'load' }); await sleep(2500);
await ev(() => { localStorage.clear(); localStorage.setItem('hexlegacy.settings.v1', JSON.stringify({ lang: 'de', tactics: false })); });
await page.reload({ waitUntil: 'load' }); await sleep(3000);
await ev(() => game.scene.getScene('Title').scene.start('HeroSelect')); await sleep(2000);
await ev(() => { const s = game.scene.getScene('HeroSelect'); s.selected = 'human_hero_knight_commander'; s.start(); }); await sleep(2500);
for (let i = 0; i < 20 && !(await ev(() => game.scene.getScenes(true).length)); i++) await sleep(500);
await ev(() => { hexDebug.advanceAct(); hexDebug.advanceAct(); const r = hexRun(); r.currentNode = r.map[r.map.length - 1].id; game.scene.getScenes(true)[0].scene.start('Battle', { config: hexDebug.finalConfig() }); });
for (let i = 0; i < 40 && !(await ev(() => game.scene.getScene('Battle')?.inputOpen)); i++) await sleep(500);
const info = () => ev(() => { const b = game.scene.getScene('Battle').battle; const vg = b.stacks.find((s) => s.def.id === 'boss_final_void_god');
  return { round: b.round, vgHp: vg.def.hp, vgLeft: vg.topHp, enemyStacks: b.stacks.filter((s) => s.side === 'enemy' && s.count > 0).map((s) => `${s.def.id.replace('summon_', '')}×${s.count}`).join(' '), log: game.scene.getScene('Battle').logLines.filter((l) => /Riss/.test(l)).length }; });
console.log('start', JSON.stringify(await info()));
await page.screenshot({ path: '/tmp/shots/voidgod_r1.png' });
await ev(() => game.scene.getScene('Battle').toggleAuto());
for (let i = 0; i < 70; i++) { await sleep(1000); const r = await ev(() => game.scene.getScene('Battle').battle.round); if (r >= 4) break; }
console.log('later', JSON.stringify(await info()));
await page.screenshot({ path: '/tmp/shots/voidgod_r4.png' });
console.log('errors', errors.join('\n') || 'none');
await browser.close();
