// v0.23: every event, every option once (fresh act-2 run with plenty of gold each time); the outcome text and
// level-ups from event experience (map -> Talent scene: level-up choice, rank upgrade, back to the map).
// Usage: node events_all.mjs [lang de|en] [textSize 0-2]  -> /tmp/shots/evall_*.png
import puppeteer from 'puppeteer-core';
const lang = process.argv[2] ?? 'de', ts = Number(process.argv[3] ?? 0);
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage(); await page.setViewport({ width: 1280, height: 720 });
let errors = [];
page.on('pageerror', (e) => errors.push(e.message + ' @ ' + (e.stack || '').split('\n').slice(0, 3).join(' | ')));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await page.evaluateOnNewDocument((l, t) => localStorage.setItem('hexlegacy.settings.v1', JSON.stringify({ lang: l, textSize: t })), lang, ts);
await page.goto('http://localhost:4174/?test', { waitUntil: 'load' }); await sleep(3000);
await page.evaluate(() => { localStorage.removeItem('hexlegacy.run.v1'); game.scene.getScene('Title').scene.start('HeroSelect'); }); await sleep(2000);
await page.evaluate(() => { const s = game.scene.getScene('HeroSelect'); s.selected = 'human_hero_knight_commander'; s.start(); });
await sleep(3000);
// finish a pending start talent first
for (let i = 0; i < 3; i++) {
  const k = await page.evaluate(() => game.scene.getScenes(true).map((s) => s.scene.key).join(','));
  if (!k.includes('Talent')) break;
  await page.evaluate(() => { const sc = game.scene.getScene('Talent'); const c = sc.children.list.find((o) => o.input?.enabled && o.list); c.emit('pointerup'); });
  await sleep(1500);
}
const base = await page.evaluate(() => JSON.stringify(hexRun()));
const ids = await page.evaluate(() => hexDebug.eventIds ?? null);
if (!ids) { console.log('hexDebug.eventIds missing'); process.exit(1); }
const stop = () => page.evaluate(() => { game.scene.getScenes(true).forEach((s) => s.scene.key !== 'Modal' && s.scene.stop()); });
let n = 0, bad = 0;
for (const id of ids) {
  const nOpts = await page.evaluate((id) => hexDebug.eventById(id).options.length, id);
  for (let i = 0; i < nOpts; i++) {
    errors = [];
    await stop(); await sleep(300);
    await page.evaluate((b, id) => {
      const r = JSON.parse(b); r.act = 2; r.gold = 500; r.leadership = 200; r.pendingLevels = 0; r.pendingTalent = null;
      r.pendingNode = { node: r.currentNode ?? r.map[0].id, kind: 'event', eventId: id };
      if (r.currentNode === null) r.currentNode = r.map[0].id;
      hexDebug.setRun(r);
      game.scene.start('Node', { kind: 'event', eventId: id });
    }, base, id);
    await sleep(1600);
    if (i === 0) await page.screenshot({ path: `/tmp/shots/evall_${id}.png` });
    const before = await page.evaluate(() => { const r = hexRun(); return { gold: r.gold, xp: r.xp, level: r.level, atk: r.atk, def: r.def, lead: r.leadership, power: r.power, know: r.knowledge }; });
    const clicked = await page.evaluate((i) => {
      const sc = game.scene.getScene('Node');
      const rows = sc.box.list.filter((o) => o.list && o.input);   // option rows (enabled ones are interactive)
      const row = rows[i];
      if (!row) return 'no row';
      if (!row.input.enabled) return 'disabled';
      row.emit('pointerup'); return 'ok';
    }, i);
    await sleep(900);
    const after = await page.evaluate(() => {
      const r = hexRun(); const sc = game.scene.getScenes(true).map((s) => s.scene.key).join(',');
      const node = game.scene.getScene('Node');
      const txt = node?.box?.list?.filter((o) => o.type === 'Text').map((o) => o.text).join(' | ').slice(0, 400);
      return { scene: sc, gold: r.gold, xp: r.xp, level: r.level, atk: r.atk, def: r.def, lead: r.leadership, power: r.power, know: r.knowledge, pl: r.pendingLevels ?? 0, bag: (r.bag ?? []).length, belt: (r.belt ?? []).filter(Boolean).length, arts: (r.artifacts ?? []).length, spells: (r.spells ?? []).map((s) => s.id + s.level).join(' '), txt };
    });
    const diff = Object.keys(before).filter((k) => before[k] !== after[k]).map((k) => `${k} ${before[k]}→${after[k]}`).join(', ');
    console.log(`${id}#${i} ${clicked} [${after.scene}] ${diff} pl=${after.pl} ${errors.join(' ; ') || 'ok'}\n    ${after.txt}`);
    await page.screenshot({ path: `/tmp/shots/evall_${id}_${i}.png` });
    if (errors.length) bad++;
    n++;
    // level-up from event experience: continue -> map -> Talent scene
    if (after.pl > 0) {
      await page.evaluate(() => { const sc = game.scene.getScene('Node'); const rows = sc.box.list.filter((o) => o.list && o.input?.enabled); rows[rows.length - 1].emit('pointerup'); });
      await sleep(2500);
      let k = await page.evaluate(() => game.scene.getScenes(true).map((s) => s.scene.key).join(','));
      await page.screenshot({ path: `/tmp/shots/evall_${id}_${i}_levelup.png` });
      for (let step = 0; step < 6 && k.includes('Talent'); step++) {
        await page.evaluate(() => { const sc = game.scene.getScene('Talent'); const c = sc.children.list.filter((o) => o.input?.enabled && o.list); c[0].emit('pointerup'); });
        await sleep(1800);
        k = await page.evaluate(() => game.scene.getScenes(true).map((s) => s.scene.key).join(','));
        if (step === 0) await page.screenshot({ path: `/tmp/shots/evall_${id}_${i}_upgrade.png` });
      }
      const r = await page.evaluate(() => { const r = hexRun(); return `level ${r.level} pl=${r.pendingLevels ?? 0} pt=${JSON.stringify(r.pendingTalent ?? null)} themes=${JSON.stringify(r.themes)}`; });
      console.log(`    level-up flow -> [${k}] ${r} ${errors.join(' ; ') || 'ok'}`);
      if (errors.length) bad++;
    }
  }
}
console.log(`${n} options, ${bad} with errors`);
await browser.close();
