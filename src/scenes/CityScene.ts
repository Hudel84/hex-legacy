import Phaser from 'phaser';
import { t } from '../core/i18n';
import { COLOR, FONT_BODY } from '../core/theme';
import { playMusic, playSfx } from '../core/audio';
import { img, sfx, loadRunUi } from '../core/assets';
import {
  BUILDINGS, LOCKED_DISTRICTS, RES, TRADE_RES, getMeta, saveMeta, level, maxLevel, nextCost, canAfford, build, blockedByTownHall,
  tradeRate, trade, type BuildingDef, type Res,
} from '../meta/meta';
import { panel, titleStyle, textStyle, resRow, shade } from '../ui/widgets';
import { Button, toast } from '../ui/Button';
import { factionOpen } from '../core/demo';

/** The city: spend meta resources on permanent buildings between runs. */
/** Effect text of a building level: own text per level, or a template for the long buildings. */
function levelText(id: string, i: number): string {
  const own = t(`building.${id}.l${i}`);
  if (!own.startsWith('[')) return own;
  const n: Record<string, Record<string, number>> = {
    townHall: { gold: 15 * i, max: i + 1 }, barracks: { n: 4 * i }, trainingYard: { atk: [0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3][i], def: [0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 3][i] },
    marketplace: { n: 6 * i }, tradingPost: { n: tradeRate(i) },
  };
  return t(`building.${id}.lv`, n[id] ?? { n: i });
}

export class CityScene extends Phaser.Scene {
  private layer!: Phaser.GameObjects.Container;
  private resBar!: Phaser.GameObjects.Container;
  private detail: Phaser.GameObjects.Container | null = null;

  constructor() { super('City'); }

  preload(): void {
    loadRunUi(this);
    img(this, 'city_overview', 'city/city_overview.webp');
    for (const b of BUILDINGS) if (factionOpen(b.district)) img(this, b.icon, `icons/buildings/${b.icon}.webp`);
    sfx(this, 'mus_city', 'audio/music/mus_city.ogg');
  }

  create(): void {
    const { width: w, height: h } = this.scale;
    this.detail = null;
    this.add.image(w / 2, h / 2, 'city_overview').setDisplaySize(w, h);
    shade(this, 0, 0, w, 180, 0.75, 0);
    this.add.text(w / 2, 50, t('city.title'), titleStyle(54)).setOrigin(0.5);
    this.resBar = this.add.container(0, 0);
    this.layer = this.add.container(0, 0);
    this.drawRes();
    this.drawBuildings();
    const m = getMeta();
    // v0.17: the city was reset once, the built levels were refunded
    if (m.resetNotice) {
      const root = this.add.container(0, 0).setDepth(200);
      root.add(this.add.rectangle(0, 0, w, h, 0x000000, 0.55).setOrigin(0).setInteractive());
      root.add(panel(this, w / 2, h / 2, 1000, 520, 'ui_panel_parchment', 60));
      root.add(this.add.text(w / 2, h / 2 - 190, t('city.resetTitle'), { ...titleStyle(40, '#4a2c10'), stroke: '#00000000', strokeThickness: 0 }).setOrigin(0.5));
      root.add(this.add.text(w / 2, h / 2 - 120, t('city.resetText'), { fontFamily: FONT_BODY, fontSize: '25px', color: '#2b1a0c', align: 'center', wordWrap: { width: 840 } }).setOrigin(0.5, 0));
      if (Object.values(m.resetNotice).some((v) => (v ?? 0) > 0)) root.add(resRow(this, w / 2, h / 2 + 60, m.resetNotice, 32, '+'));
      root.add(new Button(this, w / 2, h / 2 + 170, t('city.resetOk'), { style: 'red', width: 300, fontSize: 28, onClick: () => { m.resetNotice = null; saveMeta(); root.destroy(); } }));
    }
    const st = this.add.text(40, h - 40, t('city.stats', { runs: m.runs, wins: m.wins, floor: m.bestFloor }), textStyle(24, '#f3e6c8', true)).setOrigin(0, 1);
    const sb = this.add.graphics();
    sb.fillStyle(0x000000, 0.6).fillRoundedRect(st.x - 16, st.y - st.height - 10, st.width + 32, st.height + 20, 12);
    st.setDepth(1);
    new Button(this, w - 190, h - 70, t('battle.toTitle'), { width: 320, fontSize: 26, onClick: () => this.scene.start('Title') });
    new Button(this, w - 190, h - 200, t('title.newRun'), { style: 'red', width: 320, fontSize: 26, onClick: () => this.scene.start('HeroSelect') });
    playMusic(this, 'mus_city');
    if (!m.runs) toast(this, t('city.firstVisit'));
  }

  private drawRes(): void {
    const { width: w } = this.scale;
    this.resBar.removeAll(true);
    const m = getMeta();
    const bg = this.add.graphics();
    const row = resRow(this, w / 2, 121, m.res, 26, '', true);
    const bw = Math.max(1040, row.getBounds().width + 60);
    bg.fillStyle(0x000000, 0.55).fillRoundedRect(w / 2 - bw / 2, 92, bw, 58, 14);
    this.resBar.add([bg, row]);
  }

  private drawBuildings(): void {
    this.layer.removeAll(true);
    for (const b of BUILDINGS) if (factionOpen(b.district)) this.layer.add(this.hotspot(b));
    // demo: the buildings of the other peoples are locked
    const demoLocked = BUILDINGS.filter((b) => !factionOpen(b.district)).map((b) => ({ id: b.id, x: b.x, y: b.y, demo: true }));
    for (const d of [...LOCKED_DISTRICTS, ...demoLocked]) {
      const c = this.add.container(d.x, d.y);
      const g = this.add.graphics();
      g.fillStyle(0x000000, 0.6).fillCircle(0, 0, 40);
      const lock = this.add.image(0, -2, 'ui_icon_lock'); lock.setScale(46 / lock.width);
      const label = this.add.text(0, 52, 'demo' in d ? t(`building.${d.id}.name`) : t(`city.district.${d.id}`), { ...textStyle(20, '#d8ccb0', true), align: 'center' }).setOrigin(0.5, 0);
      c.add([g, lock, label]);
      c.setSize(90, 90).setInteractive({ useHandCursor: true });
      c.on('pointerup', () => toast(this, t('demo' in d ? 'demo.locked' : 'city.districtLocked')));
      this.layer.add(c);
    }
  }

  private hotspot(b: BuildingDef): Phaser.GameObjects.Container {
    const lv = level(b.id), max = maxLevel(b.id);
    const cost = nextCost(b.id);
    const ready = !!cost && canAfford(cost) && !blockedByTownHall(b.id);
    const c = this.add.container(b.x, b.y);
    const ring = this.add.graphics();
    ring.fillStyle(lv ? 0x1b120b : 0x000000, lv ? 0.85 : 0.6).fillCircle(0, 0, 46);
    ring.lineStyle(4, ready ? 0x9fe39f : lv ? 0xf3d48a : 0x8a7a60, 1).strokeCircle(0, 0, 46);
    const ic = this.add.image(0, 0, b.icon); ic.setScale(76 / ic.width);
    if (!lv) ic.setAlpha(0.6);
    // level: dots up to 5 levels, otherwise "4/10"
    const pips: Phaser.GameObjects.GameObject = max <= 5 ? this.add.graphics() : this.add.text(0, 56, `${lv}/${max}`, textStyle(17, lv ? '#f3d48a' : '#b8a888', true)).setOrigin(0.5);
    if (pips instanceof Phaser.GameObjects.Graphics) {
      for (let i = 0; i < max; i++) {
        pips.fillStyle(i < lv ? 0xf3d48a : 0x3b2f22, 1).fillCircle((i - (max - 1) / 2) * 14, 56, 5);
        pips.lineStyle(1, 0x000000, 1).strokeCircle((i - (max - 1) / 2) * 14, 56, 5);
      }
    }
    const label = this.add.text(0, 68, t(`building.${b.id}.name`), { ...textStyle(20, '#ffffff', true), align: 'center' }).setOrigin(0.5, 0);
    c.add([ring, ic, pips, label]);
    if (ready) {
      const up = this.add.text(32, -40, '▲', { fontFamily: FONT_BODY, fontSize: '26px', color: '#9fe39f', stroke: '#000', strokeThickness: 5 }).setOrigin(0.5);
      c.add(up);
      this.tweens.add({ targets: up, y: -46, duration: 600, yoyo: true, repeat: -1 });
    }
    c.setSize(110, 110).setInteractive({ useHandCursor: true });
    c.on('pointerover', () => { c.setScale(1.08); playSfx(this, 'ui_hover'); });
    c.on('pointerout', () => c.setScale(1));
    c.on('pointerup', () => { playSfx(this, 'ui_click'); this.openDetail(b); });
    return c;
  }

  private openDetail(b: BuildingDef): void {
    this.detail?.destroy();
    const { width: w, height: h } = this.scale;
    const root = this.add.container(0, 0).setDepth(100);
    this.detail = root;
    const dim = this.add.rectangle(0, 0, w, h, 0x000000, 0.5).setOrigin(0).setInteractive();
    dim.on('pointerup', () => this.closeDetail());
    root.add(dim);
    const PW = 820, PH = 640;
    const blocker = this.add.zone(w / 2, h / 2, PW, PH).setInteractive();
    root.add(blocker);
    root.add(panel(this, w / 2, h / 2, PW, PH, 'ui_panel_parchment', 60));
    const x0 = w / 2 - PW / 2 + 70, y0 = h / 2 - PH / 2;
    const lv = level(b.id), max = maxLevel(b.id);
    const ic = this.add.image(x0 + 70, y0 + 120, b.icon); ic.setScale(130 / ic.width);
    root.add(ic);
    root.add(this.add.text(x0 + 160, y0 + 70, t(`building.${b.id}.name`), { ...titleStyle(40, '#4a2c10'), stroke: '#00000000', strokeThickness: 0 }));
    root.add(this.add.text(x0 + 162, y0 + 125, t('city.level', { n: lv, max }), { fontFamily: FONT_BODY, fontSize: '26px', fontStyle: '700', color: '#6b4a24' }));
    const ink = { fontFamily: FONT_BODY, fontSize: '25px', color: '#2b1a0c', wordWrap: { width: PW - 140 } };
    let y = y0 + 210;
    const desc = this.add.text(x0, y, t(`building.${b.id}.desc`), ink);
    root.add(desc);
    y += desc.height + 22;
    // per-level effects (long buildings: current, next and last level only)
    const shown = max <= 5 ? Array.from({ length: max }, (_, k) => k + 1) : [...new Set([lv, lv + 1, max].filter((k) => k >= 1 && k <= max))];
    for (const i of shown) {
      const done = i <= lv;
      const line = this.add.text(x0 + 10, y, `${done ? '✔' : i === lv + 1 ? '➜' : '•'} ${t('city.levelShort', { n: i })}: ${levelText(b.id, i)}`, {
        fontFamily: FONT_BODY, fontSize: '23px', fontStyle: i === lv + 1 ? '700' : '400',
        color: done ? '#3d6b2a' : i === lv + 1 ? '#2b1a0c' : '#7a6a55', wordWrap: { width: PW - 160 },
      });
      root.add(line);
      y += line.height + 6;
    }
    const cost = nextCost(b.id);
    const yb = y0 + PH - 95;
    // trading post: a "Trade" button beside the upgrade button (or alone once fully built)
    const canTrade = b.id === 'tradingPost' && lv > 0;
    const shift = canTrade && cost ? 170 : 0;
    if (canTrade) {
      root.add(new Button(this, w / 2 - shift, yb + 15, t('city.trade'), { width: 300, fontSize: 28, onClick: () => this.openTrade() }));
    }
    if (!cost) {
      root.add(this.add.text(w / 2, canTrade ? yb - 60 : yb, t('city.maxed'), { fontFamily: FONT_BODY, fontSize: '28px', fontStyle: '700', color: '#3d6b2a' }).setOrigin(0.5));
    } else {
      const m = getMeta();
      // cost line: red where we lack resources
      const cx = this.add.container(w / 2 - 170, yb - 65);
      let xx = 0;
      for (const r of RES) {
        const need = cost[r as Res];
        if (!need) continue;
        const have = m.res[r];
        const i2 = this.add.image(xx, 0, `res_${r}`); i2.setScale(38 / Math.max(i2.width, i2.height));
        const tx = this.add.text(xx + 26, 0, String(need), { fontFamily: FONT_BODY, fontSize: '27px', fontStyle: '700', color: have >= need ? '#2b1a0c' : '#b0281a' }).setOrigin(0, 0.5);
        cx.add([i2, tx]);
        xx += 26 + tx.width + 30;
      }
      cx.x = w / 2 + shift - (xx - 30) / 2 + 10;
      root.add(cx);
      const blocked = blockedByTownHall(b.id);
      const ok = canAfford(cost) && !blocked;
      const btn = new Button(this, w / 2 + shift, yb + 15, t(lv ? 'city.upgrade' : 'city.build'), {
        style: 'red', width: shift ? 300 : 320, fontSize: 28,
        onClick: () => {
          if (build(b.id)) {
            playSfx(this, 'ui_levelup');
            this.closeDetail(); this.drawRes(); this.drawBuildings();
            toast(this, t('city.built', { name: t(`building.${b.id}.name`), n: level(b.id) }));
          } else playSfx(this, 'ui_error');
        },
      });
      btn.setEnabled(ok);
      root.add(btn);
      if (blocked) root.add(this.add.text(w / 2 + shift, yb - 25, t('city.needTownHall'), { fontFamily: FONT_BODY, fontSize: '21px', color: '#b0281a' }).setOrigin(0.5));
    }
    root.setAlpha(0);
    this.tweens.add({ targets: root, alpha: 1, duration: 140 });
    playSfx(this, 'ui_open', 0.6);
    void COLOR;
  }

  /** Trading post: give `rate` units of one resource for 1 unit of another. */
  private openTrade(): void {
    this.detail?.destroy();
    const { width: w, height: h } = this.scale;
    const root = this.add.container(0, 0).setDepth(100);
    this.detail = root;
    const dim = this.add.rectangle(0, 0, w, h, 0x000000, 0.5).setOrigin(0).setInteractive();
    dim.on('pointerup', () => this.closeDetail());
    const PW = 920, PH = 820;
    root.add([dim, this.add.zone(w / 2, h / 2, PW, PH).setInteractive(), panel(this, w / 2, h / 2, PW, PH, 'ui_panel_parchment', 60)]);
    const top = h / 2 - PH / 2;
    const ink = (size: number, bold = false, color = '#2b1a0c'): Phaser.Types.GameObjects.Text.TextStyle => ({ fontFamily: FONT_BODY, fontSize: `${size}px`, fontStyle: bold ? '700' : '400', color });
    root.add(this.add.text(w / 2, top + 80, t('city.tradeTitle'), { ...titleStyle(40, '#4a2c10'), stroke: '#00000000', strokeThickness: 0 }).setOrigin(0.5));
    const rate = tradeRate();
    root.add(this.add.text(w / 2, top + 132, t('city.tradeRate', { n: rate }), ink(26, true, '#6b4a24')).setOrigin(0.5));
    const body = this.add.container(0, 0);
    root.add(body);
    let from: Res = 'wood', to: Res = 'stone', n = 1;
    const m = getMeta();
    const maxN = (): number => Math.floor(m.res[from] / rate);
    // small text button (stepper, max)
    const small = (x: number, y: number, label: string, bw: number, on: boolean, onClick: () => void): void => {
      const g = this.add.graphics();
      g.fillStyle(on ? 0x6b4a24 : 0xa89878, 1).fillRoundedRect(x - bw / 2, y - 24, bw, 48, 10);
      g.lineStyle(2, 0x2b1a0c, 1).strokeRoundedRect(x - bw / 2, y - 24, bw, 48, 10);
      const tx = this.add.text(x, y, label, ink(24, true, on ? '#f3e6c8' : '#e8dcc0')).setOrigin(0.5);
      body.add([g, tx]);
      if (!on) return;
      const z = this.add.zone(x, y, bw, 48).setInteractive({ useHandCursor: true });
      z.on('pointerup', () => { playSfx(this, 'ui_click'); onClick(); });
      body.add(z);
    };
    const draw = (): void => {
      body.removeAll(true);
      n = Math.max(maxN() ? 1 : 0, Math.min(n, maxN()));
      const row = (y: number, label: string, sel: Res, pick: (r: Res) => void): void => {
        body.add(this.add.text(w / 2 - PW / 2 + 80, y - 80, label, ink(25, true, '#6b4a24')));
        TRADE_RES.forEach((r, i) => {
          const x = w / 2 + (i - 1.5) * 180;
          const g = this.add.graphics();
          if (r === sel) g.fillStyle(0xf3d48a, 0.85).fillRoundedRect(x - 70, y - 40, 140, 110, 14).lineStyle(4, 0x6b4a24, 1).strokeRoundedRect(x - 70, y - 40, 140, 110, 14);
          else g.lineStyle(2, 0x8a7a60, 0.8).strokeRoundedRect(x - 70, y - 40, 140, 110, 14);
          const ic = this.add.image(x, y, `res_${r}`); ic.setScale(58 / Math.max(ic.width, ic.height));
          const tx = this.add.text(x, y + 48, String(m.res[r]), ink(22, true)).setOrigin(0.5);
          const z = this.add.zone(x, y + 15, 140, 110).setInteractive({ useHandCursor: true });
          z.on('pointerup', () => { playSfx(this, 'ui_click'); pick(r); draw(); });
          body.add([g, ic, tx, z]);
        });
      };
      row(top + 255, t('city.tradeGive'), from, (r) => { if (r === to) to = from; from = r; });
      row(top + 425, t('city.tradeGet'), to, (r) => { if (r === from) from = to; to = r; });
      // amount stepper
      const ys = top + 560, mx = maxN();
      small(w / 2 - 260, ys, '−10', 90, n > 1, () => { n -= 10; draw(); });
      small(w / 2 - 160, ys, '−1', 90, n > 1, () => { n -= 1; draw(); });
      body.add(this.add.text(w / 2, ys, `× ${n}`, ink(30, true)).setOrigin(0.5));
      small(w / 2 + 160, ys, '+1', 90, n < mx, () => { n += 1; draw(); });
      small(w / 2 + 260, ys, '+10', 90, n < mx, () => { n += 10; draw(); });
      small(w / 2 + 375, ys, t('city.tradeMax'), 110, n < mx, () => { n = mx; draw(); });
      // summary: -40 [wood]  ->  +2 [stone]
      const sum = this.add.container(0, ys + 66);
      const a = this.add.text(0, 0, `−${n * rate}`, ink(30, true, mx ? '#2b1a0c' : '#b0281a')).setOrigin(0, 0.5);
      const ia = this.add.image(a.width + 26, 0, `res_${from}`); ia.setScale(40 / Math.max(ia.width, ia.height));
      const ar = this.add.text(a.width + 58, 0, '➜', ink(30, true, '#6b4a24')).setOrigin(0, 0.5);
      const b2 = this.add.text(ar.x + ar.width + 12, 0, `+${n}`, ink(30, true, '#3d6b2a')).setOrigin(0, 0.5);
      const ib = this.add.image(b2.x + b2.width + 26, 0, `res_${to}`); ib.setScale(40 / Math.max(ib.width, ib.height));
      sum.add([a, ia, ar, b2, ib]);
      sum.x = w / 2 - (ib.x + 22) / 2;
      body.add(sum);
      if (!mx) body.add(this.add.text(w / 2, ys + 112, t('city.tradeShort'), ink(21, false, '#b0281a')).setOrigin(0.5));
      const go = new Button(this, w / 2 + 170, top + PH - 80, t('city.trade'), {
        style: 'red', width: 300, fontSize: 28,
        onClick: () => {
          if (!trade(from, to, n)) { playSfx(this, 'ui_error'); return; }
          playSfx(this, 'ui_levelup');
          toast(this, t('city.tradeDone', { n, res: t(`res.${to}`) }));
          this.drawRes(); this.drawBuildings(); draw();
        },
      });
      go.setEnabled(n > 0);
      body.add([go, new Button(this, w / 2 - 170, top + PH - 80, t('city.close'), { width: 300, fontSize: 28, onClick: () => this.closeDetail() })]);
    };
    draw();
    root.setAlpha(0);
    this.tweens.add({ targets: root, alpha: 1, duration: 140 });
    playSfx(this, 'ui_open', 0.6);
  }

  private closeDetail(): void {
    this.detail?.destroy();
    this.detail = null;
  }
}
