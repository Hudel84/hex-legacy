// Plays a whole run in headless Chrome by calling scene methods; reports errors and the outcome.
// Usage: node tools/autoplay.mjs [url]
import puppeteer from 'puppeteer-core';
const url = process.argv[2] ?? 'http://localhost:4173/?test';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
await page.setViewport({ width: 960, height: 540 });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('error', (e) => { errors.push('CRASH ' + e.message); });
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const audioReq = new Set(); const bad = [];
page.on('response', (r) => { const u = r.url(); if (r.status() >= 400) bad.push(r.status() + ' ' + u); if (u.includes('/audio/')) audioReq.add(u.split('/assets/')[1]); });
// v0.24: LANG=ru|pl|zh|de plays in that language (texts, fonts, hero voices)
if (process.env.LANG_GAME) await page.evaluateOnNewDocument((l) => localStorage.setItem('hexlegacy.settings.v1', JSON.stringify({ lang: l })), process.env.LANG_GAME);
await page.goto(url, { waitUntil: 'load' });
await new Promise((r) => setTimeout(r, 3000));
await page.evaluate(() => { localStorage.clear(); game.scene.getScene('Title').scene.start('HeroSelect'); });
await new Promise((r) => setTimeout(r, 2000));
await page.evaluate((h) => { const s = game.scene.getScene('HeroSelect'); if (h) s.selected = h; s.start(); }, process.env.HERO ?? '');
// optional: a very strong hero to walk through all acts quickly (tests act changes and the final battle)
if (process.argv[4] === 'strong') { await new Promise((r) => setTimeout(r, 1500)); await page.evaluate(() => { const r = hexRun(); r.leadership = 900; r.atk = 25; r.def = 25; }); }
const log = [];
const t0 = Date.now();
let last = '';
const LIMIT = Number(process.argv[3] ?? 25) * 60 * 1000;
while (Date.now() - t0 < LIMIT) {
  await new Promise((r) => setTimeout(r, 700));
  const res = await Promise.race([new Promise((r) => setTimeout(() => r('EVAL-TIMEOUT'), 20000)), page.evaluate(() => {
    const active = game.scene.getScenes(true).map((s) => s.scene.key).filter((k) => k !== 'Modal');
    const key = active[active.length - 1];
    const sc = game.scene.getScene(key);
    try {
      if (key === 'Map') {
        if (sc.busy) { sc._busyN = (sc._busyN || 0) + 1; if (sc._busyN > 30 && sc._busyN < 33) return 'map-stuck tweens=' + sc.tweens.getTweens().length + ' token=' + Math.round(sc.token.x) + ',' + Math.round(sc.token.y) + ' timers=' + sc.time._active.length + ' camfx=' + sc.cameras.main.panEffect.isRunning + ' now=' + Math.round(sc.time.now) + ' tw=' + sc.tweens.getTweens().map(t => t.state + ':' + t.progress?.toFixed?.(2)).join('|'); return 'map-busy'; }
        const r = hexRun();
        const cur = r.currentNode === null ? null : r.map.find((n) => n.id === r.currentNode);
        const opts = cur ? cur.next.map((id) => r.map.find((n) => n.id === id)) : r.map.filter((n) => n.floor === 0);
        const n = opts[0];
        // look at the hero screen once in a while
        if (!sc._hero && r.visited.length % 4 === 3) { sc._hero = 1; game.scene.getScene('Map').input.keyboard.emit('keydown-I'); return 'hero-open'; }
        sc._hero = 0;
        sc.travel(n);
        return `map->${n.type}@${n.floor} busy=${sc.busy} lead=${r.leadership} army=${JSON.stringify(r.army)}`;
      }
      if (key === 'Hero') { sc.close(); return 'hero-close'; }
      if (key === 'Act') {
        if (sc._go) return 'act-wait';
        sc._go = 1; setTimeout(() => { sc._go = 0; }, 5000);
        const b = sc.children.list.find((o) => typeof o.setEnabled === 'function');
        b?.emit('pointerup');
        return 'act ' + (sc.final ? 'final' : hexRun().act);
      }
      if (key === 'Battle') {
        if (!sc.battle) { const L = sc.load; return 'battle-loading ' + L.totalComplete + '/' + L.totalToLoad + ' inflight:' + [...L.inflight.entries ?? L.inflight].map((f) => (f.key || f[0]?.key) + '(' + (f.type || f[0]?.type) + ')').join(','); }
        if (sc.battle.winner) {
          if (sc._done === sc.battle) return 'battle-wait';
          sc._done = sc.battle;
          if (sc.cfg.mode === 'run') sc.scene.start(sc.battle.winner === 'player' ? 'Reward' : 'RunEnd', sc.battle.winner === 'player' ? { config: sc.cfg, rank: 'SABCD'[hexRun().battlesWon % 5] } : { won: false });
          return `battle-${sc.battle.winner}`;
        }
        // tactics phase (v0.18): pick a unit, move it to a random hex of the zone, then start
        if (sc.deploying) {
          const own = sc.battle.stacks.filter((x) => x.side === 'player');
          const z = [];
          for (let c = 0; c < sc.deployCols; c++) for (let r = 0; r < 7; r++) z.push({ col: c, row: r });
          const st = own[Math.floor(Math.random() * own.length)];
          const ok = z.filter((h) => sc.battle.canDeploy(st.uid, h, sc.deployCols));
          const h = ok[Math.floor(Math.random() * ok.length)];
          const before = own.map((x) => x.pos.col + ',' + x.pos.row).join(' ');
          if (h) sc.battle.deploy(st.uid, h, sc.deployCols);
          sc.endDeploy();
          return 'deploy ' + before + ' -> ' + own.map((x) => x.pos.col + ',' + x.pos.row).join(' ') + ' saved=' + JSON.stringify(hexRun().formation);
        }
        if (!sc.auto) sc.toggleAuto();
        return 'battle';
      }
      if (key === 'Talent') {
        const c = sc.children.list.find((o) => o.type === 'Container' && o.listenerCount('pointerup') > 0);
        if (!c) return 'talent-wait';
        c.emit('pointerup');
        return 'talent-start';
      }
      if (key === 'Reward') {
        // level-ups (v0.16 talent themes): click the first card (new rank / new theme), then the first upgrade
        if (sc.levelUps > 0) {
          const c = sc.layer.list.find((o) => o.type === 'Container' && o.listenerCount('pointerup') > 0);
          if (!c) return 'reward-wait';
          c.emit('pointerup');
          return 'reward-levelup ' + JSON.stringify(hexRun().themes);
        }
        // item and consumable finds: press the first button (put on / into the belt)
        if ((sc.itemFind || sc.consFind) && sc._find !== (sc.itemFind || sc.consFind)) {
          sc._find = sc.itemFind || sc.consFind;
          if (sc.itemFind) sc.showItemFind(); else sc.showConsFind();
          const b = sc.layer.list.find((o) => typeof o.setEnabled === 'function');
          b?.emit('pointerup');
          return 'reward-find ' + JSON.stringify(sc._find);
        }
        if (sc._done === sc.layer) return 'reward-wait';
        sc._done = sc.layer;
        const fresh = (sc.draft ?? []).filter((id) => !hexRun().army.some((x) => x.unitId === id)); if (sc.cfg.reward.draft && fresh.length && hexRun().army.length < 3) sc.pick(fresh[0]); else sc.finish();
        return 'reward';
      }
      if (key === 'Node') {
        // the box is reused by every page of the node: its first child is new on each page
        if (sc._done === sc.box.list[0]) return 'node-wait';
        sc._done = sc.box.list[0];
        if (sc.kind === 'event') {
          // v0.23: take the first possible option (then "continue" / "to battle") instead of leaving at once
          const row = sc.box.list.find((o) => o.list && o.input?.enabled);
          if (!row) { sc.leave(); return `event ${sc.eventId} (left)`; }
          row.emit('pointerup');
          const r = hexRun();
          return `event ${sc.eventId} gold=${r.gold} xp=${r.xp} lvl=${r.level} pl=${r.pendingLevels ?? 0}`;
        }
        if (sc.kind === 'shop' && hexRun().gold >= 60) { hexRun().gold -= 45; hexRun().atk += 1; }
        if (sc.kind === 'shop') { sc.gearShop?.(); sc.magicShop?.(); sc.training?.(); }
        sc.leave(); return `node ${sc.kind}`;
      }
      if (key === 'RunEnd') return `END won=${sc.won}`;
      return `other ${key} ` + game.scene.scenes.filter((s) => s.sys.settings.status > 0).map((s) => s.scene.key + ':' + s.sys.settings.status).join(',');
    } catch (e) { return 'ERR ' + e.message; }
  })]);
  if (res === 'EVAL-TIMEOUT') { log.push('EVAL-TIMEOUT (page hung?) ' + JSON.stringify(await page.metrics().catch(() => ({})))); break; }
  if (res !== last && !['battle', 'map-busy', 'battle-wait', 'reward-wait', 'node-wait', 'act-wait'].includes(res) && !res.startsWith('other')) log.push(Math.round((Date.now() - t0) / 1000) + 's ' + res.replace(/ army=.*/, ''));
  last = res;
  if (res.startsWith('END') || res.startsWith('ERR')) break;
}
console.log(log.join('\n'));
console.log('audio:', [...audioReq].sort().join(' ')); console.log('bad:', bad.join('\n') || 'none');
console.log('errors:', errors.length ? errors.join('\n') : 'none');
await browser.close();
