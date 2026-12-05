// v0.24: tour through the main screens in one language (fonts, line breaks, text length).
// Usage: node lang_tour.mjs <lang> [textSize 0-2]  -> /tmp/shots/tour_<lang>[_t<size>]_<nn>_<screen>.png
import puppeteer from 'puppeteer-core';
const lang = process.argv[2] ?? 'zh', ts = Number(process.argv[3] ?? 0);
const pre = `tour_${lang}${ts ? '_t' + ts : ''}`;
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage(); await page.setViewport({ width: 1280, height: 720 });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ev = (f, a) => page.evaluate(f, a);
let n = 0;
const shot = async (name) => { n++; await page.screenshot({ path: `/tmp/shots/${pre}_${String(n).padStart(2, '0')}_${name}.png` }); };
const keys = () => ev(() => game.scene.getScenes(true).map((s) => s.scene.key).join(','));
await page.evaluateOnNewDocument((l, t) => { localStorage.clear(); localStorage.setItem('hexlegacy.settings.v1', JSON.stringify({ lang: l, textSize: t })); }, lang, ts);
await page.goto('http://localhost:4174/?test', { waitUntil: 'load' }); await sleep(4000);
await shot('title');
await ev(() => game.scene.getScene('Title').scene.start('HeroSelect')); await sleep(2500);
await shot('heroselect');
await ev(() => { const s = game.scene.getScene('HeroSelect'); s.selected = 'human_hero_knight_commander'; s.start(); }); await sleep(3500);
if ((await keys()).includes('Talent')) { await shot('starttalent'); await ev(() => { const sc = game.scene.getScene('Talent'); sc.children.list.find((o) => o.input?.enabled && o.list).emit('pointerup'); }); await sleep(2500); }
await shot('map');
// battle: travel to the first node
await ev(() => { const sc = game.scene.getScene('Map'); const r = hexRun(); sc.travel(r.map.filter((x) => x.floor === 0)[0]); }); await sleep(5000);
if ((await keys()).includes('Battle')) {
  await shot('tactics');
  await ev(() => { const sc = game.scene.getScene('Battle'); sc.input.keyboard.emit('keydown-ENTER'); }); await sleep(2500);
  await shot('battle');
  await ev(() => { const sc = game.scene.getScene('Battle'); const st = sc.battle.stacks.find((s) => s.side === 'enemy'); sc.showUnitInfo?.(st); }); await sleep(1200);
  await shot('battle_info');
  // let the battle end fast: kill the enemies, then the reward
  await ev(() => { const sc = game.scene.getScene('Battle'); sc.scene.start('Reward', { config: sc.cfg, rank: 'A' }); }); await sleep(3500);
  await shot('reward');
}
await ev(() => game.scene.getScenes(true).forEach((s) => s.scene.key !== 'Modal' && s.scene.stop())); await sleep(300);
await ev(() => { const r = hexRun(); r.gold = 400; game.scene.start('Node', { kind: 'shop' }); }); await sleep(3000);
await shot('shop');
for (const id of ['rival_champion', 'alchemist_wagon', 'sealed_vault']) {
  await ev(() => game.scene.getScenes(true).forEach((s) => s.scene.key !== 'Modal' && s.scene.stop())); await sleep(300);
  await ev((id) => { const r = hexRun(); r.pendingNode = { node: r.currentNode ?? r.map[0].id, kind: 'event', eventId: id }; game.scene.start('Node', { kind: 'event', eventId: id }); }, id); await sleep(2200);
  await shot('event_' + id);
}
await ev(() => { const sc = game.scene.getScene('Node'); sc.box.list.filter((o) => o.list && o.input?.enabled)[0].emit('pointerup'); }); await sleep(1200);
await shot('event_outcome');
await ev(() => game.scene.getScenes(true).forEach((s) => s.scene.key !== 'Modal' && s.scene.stop())); await sleep(300);
await ev(() => game.scene.start('Hero', { caller: 'Map' })); await sleep(2500);
await shot('hero');
await ev(() => game.scene.getScenes(true).forEach((s) => s.scene.key !== 'Modal' && s.scene.stop())); await sleep(300);
await ev(() => { const r = hexRun(); r.xp = 0; r.pendingLevels = 1; r.level += 1; hexDebug.setRun(r); game.scene.start('Talent'); }); await sleep(2500);
await shot('levelup');
await ev(() => game.scene.getScenes(true).forEach((s) => s.scene.key !== 'Modal' && s.scene.stop())); await sleep(300);
await ev(() => game.scene.start('City')); await sleep(3500);
await shot('city');
await ev(() => game.scene.getScenes(true).forEach((s) => s.scene.key !== 'Modal' && s.scene.stop())); await sleep(300);
await ev(() => game.scene.start('Act', {})); await sleep(2500);
await shot('act');
console.log(`${lang} t${ts}: ${n} screens; errors: ${errors.join(' ; ') || 'none'}`);
await browser.close();
