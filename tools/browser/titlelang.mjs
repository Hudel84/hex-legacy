// v0.22.6: language change on the title after visiting it twice (title → hero selection → title)
// used to rename the destroyed buttons of the first visit: "null is not an object (this.data.drawImage)".
// Also: a rejected AudioContext.resume() must not show the error box.
// usage: node titlelang.mjs "http://localhost:4174/?test"
import puppeteer from 'puppeteer-core';
const url = process.argv[2] ?? 'http://localhost:4174/?test';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const p = await b.newPage();
await p.setViewport({ width: 1280, height: 720 });
const errs = [];
p.on('pageerror', (e) => errs.push(String(e)));
await p.goto(url);
const until = async (fn, ms = 30000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await p.evaluate(fn)) return; await new Promise((r) => setTimeout(r, 200)); } throw new Error('timeout ' + fn); };
const box = () => p.evaluate(() => document.getElementById('hex-error')?.textContent ?? '');
await until(() => window.game?.scene.isActive('Title'));
for (let i = 0; i < 2; i++) {
  await p.evaluate(() => game.scene.getScene('Title').scene.start('HeroSelect'));
  await until(() => game.scene.isActive('HeroSelect'));
  await p.evaluate(() => game.scene.getScene('HeroSelect').scene.start('Title'));
  await until(() => game.scene.isActive('Title'));
}
// change the language the way the settings window does
for (const lang of ['de', 'en']) {
  await p.evaluate(() => game.scene.getScene('Title').scene.launch('Modal', { kind: 'settings' }));
  await until(() => game.scene.isActive('Modal'));
  await p.evaluate((l) => {
    const m = game.scene.getScene('Modal');
    const all = m.panel.list;
    const zones = all.filter((o) => o.type === 'Zone' && o.input);
    // language radios are the first zones after the X: find the one whose label is the wanted language
    const want = l === 'de' ? 'Deutsch' : 'English';
    const z = zones.find((zz) => all.some((t) => t.type === 'Text' && t.text === want && Math.abs(t.y - zz.y) < 2 && t.x < zz.x));
    z.emit('pointerup', game.input.activePointer);
  }, lang);
  await new Promise((r) => setTimeout(r, 600));
  console.log('lang', lang, 'title button:', await p.evaluate(() => game.scene.getScene('Title').children.list.filter((o) => o.label).map((o) => o.label.text)[0]));
  await p.evaluate(() => game.scene.stop('Modal'));
  await new Promise((r) => setTimeout(r, 300));
}
// a rejected resume() like on an iPad coming back from the background
await p.evaluate(async () => { const c = new AudioContext(); await c.close(); c.resume(); c.suspend(); });
await new Promise((r) => setTimeout(r, 800));
console.log('page errors:', errs.length ? errs : 'none');
console.log('error box:', JSON.stringify(await box()));
await b.close();
