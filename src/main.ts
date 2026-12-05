import { ITEMS } from './run/items';
import Phaser from 'phaser';
import { GAME_W, GAME_H, VERSION } from './core/theme';
import { installTextScale } from './core/textScale';
import { installCjkWrap } from './core/cjkWrap';
import { installTouch } from './core/touch';
import { installMobile } from './core/mobile';
import { run as currentRun, advanceAct, setRun } from './run/state';
import { EVENT_IDS, eventById } from './run/events';
import { finalConfig, buildEnemy, battleConfig } from './run/encounters';
import { UNITS } from './data/units';
import { BootScene } from './scenes/BootScene';
import { PreloadScene } from './scenes/PreloadScene';
import { TitleScene } from './scenes/TitleScene';
import { ModalScene } from './scenes/ModalScene';
import { BattleScene } from './scenes/BattleScene';
import { HeroSelectScene } from './scenes/HeroSelectScene';
import { MapScene } from './scenes/MapScene';
import { NodeScene } from './scenes/NodeScene';
import { RewardScene } from './scenes/RewardScene';
import { RunEndScene } from './scenes/RunEndScene';
import { CityScene } from './scenes/CityScene';
import { HeroScene } from './scenes/HeroScene';
import { TalentScene } from './scenes/TalentScene';
import { ActScene } from './scenes/ActScene';

// ?test: real-time deltas so slow headless test browsers run the game at normal speed
const params = new URLSearchParams(location.search);
const testMode = params.has('test');

// Phaser suspends/resumes the audio context on blur, focus and when the tab becomes visible again
// without handling the promise. On iPad/iPhone that can fail (e.g. app switch, lock screen) and showed
// an empty error box (v0.22.5). Mark those promises as handled; callers still see the result.
for (const C of [window.AudioContext, (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext]) {
  const proto = C?.prototype as (AudioContext & { __hexSafe?: boolean }) | undefined;
  if (!proto || proto.__hexSafe) continue;
  proto.__hexSafe = true;
  for (const m of ['resume', 'suspend'] as const) {
    const orig = proto[m];
    if (typeof orig !== 'function') continue;
    proto[m] = function (this: AudioContext): Promise<void> {
      const p = orig.call(this);
      p?.catch?.(() => undefined);
      return p;
    };
  }
}

installCjkWrap();
installTextScale();
installTouch();
const game = new Phaser.Game({
  fps: testMode ? { smoothStep: false, min: 4 } : undefined,
  type: params.has('canvas') ? Phaser.CANVAS : Phaser.AUTO,
  parent: 'game',
  width: GAME_W,
  height: GAME_H,
  backgroundColor: '#0d0a08',
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  scene: [BootScene, PreloadScene, TitleScene, ModalScene, BattleScene, HeroSelectScene, MapScene, NodeScene, RewardScene, RunEndScene, CityScene, HeroScene, ActScene, TalentScene],
});

installMobile(game);

// handy for automated tests and debugging in the browser console
(window as unknown as { game: Phaser.Game }).game = game;
(window as unknown as { hexRun: typeof currentRun }).hexRun = currentRun;
(window as unknown as { hexUnits: typeof UNITS }).hexUnits = UNITS;
(window as unknown as { hexItems: typeof ITEMS }).hexItems = ITEMS;
(window as unknown as { hexDebug: object }).hexDebug = { advanceAct, finalConfig, buildEnemy, battleConfig, eventIds: EVENT_IDS, eventById, setRun };

// Errors become visible for testers (a small box with the message, click to close),
// so a bug report can include a screenshot instead of "the window was missing".
function showError(msg: string): void {
  let box = document.getElementById('hex-error');
  if (!box) {
    box = document.createElement('div');
    box.id = 'hex-error';
    box.style.cssText = 'position:fixed;left:12px;bottom:12px;max-width:520px;z-index:9999;background:#5a1410ee;color:#fff;'
      + 'font:13px/1.4 sans-serif;padding:10px 14px;border:1px solid #ff8a70;border-radius:6px;cursor:pointer;white-space:pre-wrap';
    box.title = 'click to close';
    box.onclick = () => box?.remove();
    document.body.appendChild(box);
  }
  const scenes = game.scene.getScenes(true).map((s) => s.scene.key).join(', ');
  box.textContent = `Fehler / Error (v${VERSION}) – ${scenes}\n${msg}`.slice(0, 900);
}
/** Message + the first stack lines (6, so the game's own caller is visible below Phaser's functions). */
function describe(err: unknown, fallback = ''): string {
  if (err && typeof err === 'object') {
    const e = err as { name?: string; message?: string; stack?: string };
    const head = [e.name, e.message].filter(Boolean).join(': ') || fallback || Object.prototype.toString.call(err);
    const stack = (e.stack ?? '').split('\n').filter((l) => l.trim() && !(e.message && l.includes(e.message))).slice(0, 6).join('\n');
    return stack ? `${head}\n${stack}` : head;
  }
  return String(err ?? fallback) || fallback || '(no details)';
}
window.addEventListener('error', (e) => {
  // "Script error." without details comes from a foreign script (browser extension, translator): not ours
  if (!e.error && /^script error\.?$/i.test(e.message ?? '')) { console.warn('foreign script error ignored'); return; }
  showError(describe(e.error, e.message));
});
window.addEventListener('unhandledrejection', (e) => {
  const r = e.reason as { name?: string } | undefined;
  // the browser refused to start/stop sound or a video (no user gesture yet, app in the background): harmless
  if (r && ['NotAllowedError', 'AbortError', 'InvalidStateError'].includes(r.name ?? '')) { console.warn('ignored', r); return; }
  showError(describe(e.reason, 'Promise rejected'));
});
