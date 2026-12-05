import { settingsButton, fullscreenButton } from '../ui/settingsButton';
import { ascOf } from '../run/ascension';
import { ascBadge } from '../ui/ascUi';
import { basePerkId } from '../run/talents';
import { themeName, rankLabel, rankLines } from '../ui/talentUi';
import Phaser from 'phaser';
import { holdInfo } from '../core/touch';
import { t } from '../core/i18n';
import { COLOR } from '../core/theme';
import { playMusic, playSfx, mapMusic } from '../core/audio';
import { img, sfx, loadRunUi } from '../core/assets';
import { run, save, availableNodes, nodeById, rng, commitRng, count , heroTotals, nextPendingUp, levelUpUnit } from '../run/state';
import { openUpgradeChoice } from '../ui/upgradeUi';
import type { MapNode, NodeType } from '../run/mapgen';
import { buildEnemy, battleConfig, finalConfig } from '../run/encounters';
import { EVENT_IDS } from '../run/events';
import { heroById } from '../run/heroes';
import { ArmyPanel } from '../ui/ArmyPanel';
import { panel, textStyle, titleStyle, fitWidth } from '../ui/widgets';
import { Button, toast } from '../ui/Button';
import { perkById, perkIconKey } from '../run/perks';

/** Adventure map picture of each biome. */
export const ADVMAP: Record<string, string> = {
  meadows: 'advmap_act1_meadows', autumn_forest: 'advmap_act1_autumn_forest', rocky_coast: 'advmap_act1_rocky_coast',
  swamp_ruins: 'advmap_act2_swamp_ruins', graveyard: 'advmap_act2_cursed_graveyard', snowy_pass: 'advmap_act2_snowy_pass',
  volcanic: 'advmap_act3_volcanic', crystal_cavern: 'advmap_act3_crystal_cavern', demon_wasteland: 'advmap_act3_demon_wasteland',
};
import { loadSpellIcons, spellIcon, spellName, levelStars, spellTooltipLines } from '../ui/spellUi';
import { spellMax } from '../run/state';
import { perkLines, rarityLabel, RARITY_COLOR, tooltip, loadPerkIcons } from '../ui/perkUi';

const MAP_X = 420;
const MAP_W = 1080;
const MAP_H = Math.round(MAP_W * 1920 / 1072);
const ICON: Record<NodeType, string> = {
  battle: 'node_battle', elite: 'node_elite', event: 'node_event', shop: 'node_shop',
  rest: 'node_rest', treasure: 'node_treasure', shrine: 'node_shrine', boss: 'node_boss',
};
const LEGEND: NodeType[] = ['battle', 'elite', 'event', 'shop', 'rest', 'treasure', 'shrine', 'boss'];

const px = (n: MapNode) => MAP_X + n.x * MAP_W;
const py = (n: MapNode) => n.y * MAP_H;

export class MapScene extends Phaser.Scene {
  private token!: Phaser.GameObjects.Sprite;
  private busy = false;
  private tip!: Phaser.GameObjects.Text;
  private armyPanel!: ArmyPanel;

  constructor() { super('Map'); }

  preload(): void {
    const r = run();
    loadRunUi(this);
    ArmyPanel.preload(this);
    const biomeMap = ADVMAP;
    const mk = biomeMap[r.biome] ?? 'advmap_act1_meadows';
    img(this, mk, `map/biomes/${mk}.webp`);
    for (const k of ['node_battle', 'node_elite', 'node_event', 'node_shop', 'node_rest', 'node_shrine', 'node_boss']) img(this, k, `map/${k}.webp`);
    img(this, 'node_treasure', 'map/objects/mapobj_treasure_chest.webp');
    for (const k of ['ring_available', 'ring_current', 'ring_visited', 'path_dot', 'path_dot_lit', 'marker_check']) img(this, k, `map/node_states/${k}.webp`);
    const wk = this.walkKey();
    if (!this.textures.exists(wk)) this.load.spritesheet(wk, `assets/map/animated/anim_map_hero_${wk.slice(5)}_walk_sheet_8x4.webp`, { frameWidth: 320, frameHeight: 320 });
    sfx(this, mapMusic(r.act), `audio/music/${mapMusic(r.act)}.ogg`);
    loadPerkIcons(this, [...(r.talents ?? []), ...(r.artifacts ?? [])].map(perkById));
    loadSpellIcons(this, (r.spells ?? []).map((x) => x.id));
  }

  create(): void {
    const r = run();
    const { width: w, height: h } = this.scale;
    this.busy = false;
    // an event, rest or shrine was not finished (reload, crash): open it again
    // a talent rank whose upgrade was not chosen yet (start talent, reload): choose it first
    // level-ups from event experience (v0.23) are chosen here too
    if (r.pendingTalent || (r.pendingLevels ?? 0) > 0) { this.time.delayedCall(0, () => this.scene.start('Talent')); return; }
    const p = r.pendingNode;
    if (p && p.node === r.currentNode) {
      this.time.delayedCall(0, () => {
        // an unfinished battle (reload in the middle of it, v0.22.3): the same battle again from the start
        if (p.kind === 'battle' && p.enemy) this.scene.start('Battle', { config: battleConfig(nodeById(p.node), p.enemy, p.rewardMul) });
        else if (p.kind === 'final') this.scene.start('Battle', { config: finalConfig() });
        else this.scene.start('Node', { kind: p.kind, eventId: p.eventId });
      });
    }
    else if (p) { delete r.pendingNode; save(); }
    // city smithy (v0.20.7): the start units' first level comes with a chosen upgrade
    if (!(p && p.node === r.currentNode) && nextPendingUp(r)) this.time.delayedCall(0, () => this.smithyChoice());
    const biomeMap = ADVMAP;
    const mk = biomeMap[r.biome] ?? 'advmap_act1_meadows';

    // world: the map image in the middle column
    this.cameras.main.setBackgroundColor('#120c08');
    this.add.image(MAP_X, 0, mk).setOrigin(0).setDisplaySize(MAP_W, MAP_H);
    this.cameras.main.setBounds(0, 0, w, MAP_H);

    // paths
    const visited = new Set(r.visited);
    const traveled = new Set<string>();
    for (let i = 1; i < r.visited.length; i++) traveled.add(`${r.visited[i - 1]}>${r.visited[i]}`);
    const dots = this.add.container(0, 0);
    // contrast (v0.20.4, tester feedback on the bright meadows): light halo under every path dot
    const halos = this.add.graphics();
    dots.add(halos);
    for (const n of r.map) {
      for (const nid of n.next) {
        const m = nodeById(nid);
        const lit = traveled.has(`${n.id}>${m.id}`);
        const x1 = px(n), y1 = py(n), x2 = px(m), y2 = py(m);
        const len = Math.hypot(x2 - x1, y2 - y1);
        const steps = Math.floor((len - 90) / 26);
        for (let k = 0; k <= steps; k++) {
          const f = (45 + k * 26) / len;
          const dx = x1 + (x2 - x1) * f, dy = y1 + (y2 - y1) * f;
          halos.fillStyle(0x1a1006, 0.55).fillCircle(dx, dy + 1, lit ? 12 : 10);
          halos.fillStyle(0xfff1c8, lit ? 0.9 : 0.75).fillCircle(dx, dy, lit ? 10.5 : 8.5);
          const d = this.add.image(dx, dy, lit ? 'path_dot_lit' : 'path_dot');
          d.setScale((lit ? 19 : 16) / d.width);
          dots.add(d);
        }
      }
    }

    // nodes
    const avail = new Set(availableNodes().map((n) => n.id));
    const plates = this.add.graphics();   // dark plate with a light rim under every node icon (contrast)
    for (const n of r.map) {
      const x = px(n), y = py(n);
      const size = n.type === 'boss' ? 170 : 84;
      const isAvail = avail.has(n.id) && !this.busy;
      const isVisited = visited.has(n.id);
      if (n.type !== 'boss') {
        plates.fillStyle(0x000000, 0.25).fillCircle(x + 2, y + 4, size * 0.56);
        plates.fillStyle(0x24170b, isVisited ? 0.45 : 0.62).fillCircle(x, y, size * 0.54);
        plates.lineStyle(3, 0xf3e2b0, isVisited ? 0.45 : 0.85).strokeCircle(x, y, size * 0.54);
      }
      if (isAvail) {
        const ring = this.add.image(x, y, 'ring_available');
        ring.setScale((size * 1.45) / ring.width);
        this.tweens.add({ targets: ring, scale: ring.scale * 1.12, alpha: 0.6, duration: 700, yoyo: true, repeat: -1 });
      } else if (n.id === r.currentNode) {
        const ring = this.add.image(x, y, 'ring_current'); ring.setScale((size * 1.45) / ring.width);
      }
      const icon = this.add.image(x, y, ICON[n.type]);
      icon.setScale(size / Math.max(icon.width, icon.height));
      if (!isAvail && !isVisited && n.id !== r.currentNode) icon.setAlpha(0.92);
      if (isVisited && n.id !== r.currentNode) {
        icon.setAlpha(0.55);
        const chk = this.add.image(x + size * 0.3, y + size * 0.25, 'marker_check'); chk.setScale(36 / chk.width);
      }
      if (isAvail) {
        holdInfo(icon.setInteractive({ useHandCursor: true }));
        const base = icon.scale;
        icon.on('pointerover', () => { icon.setScale(base * 1.15); this.showTip(n, x, y - size * 0.75); playSfx(this, 'ui_hover'); });
        icon.on('pointerout', () => { icon.setScale(base); this.tip.setVisible(false); });
        icon.on('pointerup', () => this.travel(n));
      } else {
        holdInfo(icon.setInteractive());
        icon.on('pointerover', () => this.showTip(n, x, y - size * 0.75));
        icon.on('pointerout', () => this.tip.setVisible(false));
      }
    }

    // hero token
    const wk = this.walkKey();
    if (!this.anims.exists(`${wk}_anim`)) {
      this.anims.create({ key: `${wk}_anim`, frames: this.anims.generateFrameNumbers(wk, { start: 0, end: 31 }), frameRate: 16, repeat: -1 });
    }
    const start = r.currentNode !== null ? nodeById(r.currentNode) : null;
    const tx = start ? px(start) : MAP_X + MAP_W / 2;
    const ty = start ? py(start) : MAP_H - 25;
    this.token = this.add.sprite(tx, ty + 10, wk, 0).setOrigin(0.5, 0.92).setDepth(50);
    this.token.setScale(120 / 320);

    this.tip = this.add.text(0, 0, '', { ...textStyle(24, COLOR.light, true), backgroundColor: '#1b120bdd', padding: { x: 10, y: 6 } })
      .setOrigin(0.5, 1).setDepth(100).setVisible(false);

    // initial scroll: show the current position in the lower part of the screen
    this.cameras.main.scrollY = Phaser.Math.Clamp(ty - h * 0.65, 0, MAP_H - h);

    // scrolling with wheel and drag
    this.input.on(Phaser.Input.Events.POINTER_WHEEL, (_p: Phaser.Input.Pointer, _o: unknown, _dx: number, dy: number) => {
      this.cameras.main.scrollY = Phaser.Math.Clamp(this.cameras.main.scrollY + dy, 0, MAP_H - h);
    });
    let dragY: number | null = null;
    this.input.on(Phaser.Input.Events.POINTER_DOWN, (p: Phaser.Input.Pointer) => { dragY = p.y; });
    this.input.on(Phaser.Input.Events.POINTER_UP, () => { dragY = null; });
    this.input.on(Phaser.Input.Events.POINTER_MOVE, (p: Phaser.Input.Pointer) => {
      if (dragY !== null && p.isDown) {
        this.cameras.main.scrollY = Phaser.Math.Clamp(this.cameras.main.scrollY - (p.y - dragY), 0, MAP_H - h);
        dragY = p.y;
      }
    });

    // fixed UI
    this.armyPanel = new ArmyPanel(this, 10, 20);
    this.armyPanel.setDepth(200);
    const right = this.add.container(1510, 20).setScrollFactor(0).setDepth(200);
    right.add(panel(this, 200, 520, 400, 1040));
    right.add(this.add.text(200, 50, t('run.act', { n: r.act }), titleStyle(34)).setOrigin(0.5));
    right.add(this.add.text(200, 95, t(`biome.${r.biome}`), textStyle(24, '#e8dcc0')).setOrigin(0.5));
    if (ascOf(r) > 0) right.add(ascBadge(this, 318, 52, ascOf(r), 18));
    right.add(settingsButton(this, 92, 52, 54));   // settings during a run (v0.20.4)
    // node legend in two columns (v0.24.1, Ben): leaves room below for many artifacts
    LEGEND.forEach((type, i) => {
      const col = Math.floor(i / 4), row = i % 4;
      const x = 48 + col * 182, y = 145 + row * 48;
      const ic = this.add.image(x, y, ICON[type]); ic.setScale(40 / Math.max(ic.width, ic.height));
      right.add(ic);
      right.add(fitWidth(this.add.text(x + 30, y, t(`node.${type}`), textStyle(20)).setOrigin(0, 0.5), 140));
    });
    // talents and artifacts with tooltips
    const perkGrid = (title: string, ids: string[], y0: number): number => {
      right.add(this.add.text(200, y0, title, titleStyle(24)).setOrigin(0.5, 0));
      if (!ids.length) { right.add(this.add.text(200, y0 + 40, t('map.none'), textStyle(18, '#c9b896')).setOrigin(0.5, 0)); return y0 + 80; }
      ids.forEach((id, i) => {
        const p = perkById(id);
        const x = 60 + (i % 5) * 70, y = y0 + 64 + Math.floor(i / 5) * 70;
        const bg = this.add.graphics();
        bg.fillStyle(0x000000, 0.45).fillRoundedRect(x - 30, y - 30, 60, 60, 10);
        bg.lineStyle(2, Phaser.Display.Color.HexStringToColor(RARITY_COLOR[p.cursed ? 'cursed' : p.rarity]).color, 1).strokeRoundedRect(x - 30, y - 30, 60, 60, 10);
        const ic = this.add.image(x, y, perkIconKey(p)).setInteractive();
        ic.setScale(52 / Math.max(ic.width, ic.height));
        tooltip(this, ic, `${t(`perk.${p.id}`)} (${rarityLabel(p)})`, perkLines(p));
        right.add([bg, ic]);
      });
      return y0 + 64 + Math.ceil(ids.length / 5) * 70;
    };
    // talent themes: one icon per theme with its rank; tooltip = rank effects and chosen upgrades
    const themeGrid = (y0: number): number => {
      right.add(this.add.text(200, y0, t('map.talents'), titleStyle(24)).setOrigin(0.5, 0));
      const themes = r.themes ?? [];
      themes.forEach((th, i) => {
        const x = 80 + i * 120, y = y0 + 70;
        const p = perkById(basePerkId(th.id, 1));
        const col = RARITY_COLOR[th.rank === 3 ? 'legendary' : th.rank === 2 ? 'rare' : 'common'];
        const bg = this.add.graphics();
        bg.fillStyle(0x000000, 0.45).fillRoundedRect(x - 34, y - 34, 68, 68, 10);
        bg.lineStyle(2, Phaser.Display.Color.HexStringToColor(col).color, 1).strokeRoundedRect(x - 34, y - 34, 68, 68, 10);
        const ic = this.add.image(x, y, perkIconKey(p)).setInteractive();
        ic.setScale(58 / Math.max(ic.width, ic.height));
        const lines: string[] = [];
        for (let k = 1; k <= th.rank; k++) {
          lines.push(`${rankLabel(k)}: ${rankLines(th.id, k).join(', ') || '–'}`);
          for (const id of (r.talents ?? []).filter((x) => x.startsWith(`${th.id}_r${k}`) && x !== basePerkId(th.id, k))) {
            lines.push(`  • ${t(`perk.${id}`)}: ${perkLines(perkById(id)).join(', ')}`);
          }
        }
        tooltip(this, ic, `${themeName(th.id)} (${rankLabel(th.rank)})`, lines);
        right.add([bg, ic, this.add.text(x, y + 44, rankLabel(th.rank), textStyle(15, col, true)).setOrigin(0.5, 0)]);
      });
      return y0 + (themes.length ? 140 : 60);
    };
    let py0 = themeGrid(350);
    const legacy = (r.talents ?? []).filter((id) => perkById(id)?.legacy);
    if (legacy.length) py0 = perkGrid(t('map.oldTalents'), legacy, py0);
    py0 = perkGrid(t('map.artifacts'), r.artifacts ?? [], py0 + 6);
    // spells with tooltips (level stars below the icon)
    const book = r.spells ?? [];
    right.add(this.add.text(200, py0 + 6, t('map.spells'), titleStyle(24)).setOrigin(0.5, 0));
    book.forEach((x, i) => {
      const cx = 60 + (i % 5) * 70, cy = py0 + 70 + Math.floor(i / 5) * 80;
      const ic = spellIcon(this, cx, cy, x.id, 60);
      ic.setInteractive();
      tooltip(this, ic, `${spellName(x.id)} ${levelStars(x.level, spellMax(x.id))}`, spellTooltipLines(x.id, heroTotals(r).power, x.level));
      right.add(ic);
      right.add(this.add.text(cx, cy + 32, '★'.repeat(x.level), textStyle(14, '#ffe08a', true)).setOrigin(0.5, 0));
    });
    right.setScrollFactor(0, 0, true);
    const menu = new Button(this, 1710, 990, t('map.menu'), { width: 300, fontSize: 26, onClick: () => { save(); this.scene.start('Title'); } });
    menu.setScrollFactor(0).setDepth(201);

    // The side panels get their own camera that never scrolls. Otherwise clicks on objects inside the
    // fixed panels are tested against the scrolled map and hit the wrong thing (portrait -> army unit).
    const uiObjs = new Set<Phaser.GameObjects.GameObject>([this.armyPanel, right, menu]);
    // full screen (phones/tablets, v0.21): top-left corner of the army panel
    const fs = fullscreenButton(this, 72, 92, 54);
    if (fs) { fs.setScrollFactor(0).setDepth(201); uiObjs.add(fs); }
    const uiCam = this.cameras.add(0, 0, this.scale.width, this.scale.height).setName('ui');
    uiCam.ignore(this.children.list.filter((o) => !uiObjs.has(o)));
    this.cameras.main.ignore([...uiObjs]);
    // objects added later: fixed ones (tooltips, toasts) belong to the UI camera, the rest to the map
    this.events.on(Phaser.Scenes.Events.ADDED_TO_SCENE, (o: Phaser.GameObjects.GameObject) => {
      this.time.delayedCall(0, () => {
        if (!o.active || o.parentContainer) return;
        if ((o as unknown as { scrollFactorY?: number }).scrollFactorY === 0) this.cameras.main.ignore(o); else uiCam.ignore(o);
      });
    });

    playMusic(this, mapMusic(run().act));
    if (!availableNodes().length) toast(this, '…');
  }

  /** Walking hero token of the run's people (sheet key walk_<people>). */
  /** One open smithy level: choose the upgrade, then the map is drawn again (next open level, new stars). */
  private smithyChoice(): void {
    const r = run();
    const s = nextPendingUp(r);
    if (!s) { save(); return; }
    const root = openUpgradeChoice(this, s, (up) => {
      levelUpUnit(s, up); r.pendingUps!.shift(); save();
      playSfx(this, 'ui_equip');
      this.scene.restart();
    });
    root.add(this.add.text(this.scale.width / 2, 30, t('upg.smithy'), textStyle(22, '#ffe08a', true)).setOrigin(0.5, 0));
    root.setScrollFactor(0, 0, true);   // fixed on screen (UI camera), not on the scrolled map
  }

  private walkKey(): string {
    const f = heroById(run().heroId).faction;
    return `walk_${({ human: 'humans', undead: 'undead', elf: 'elves', dwarf: 'dwarves', orc: 'orcs', demon: 'demons' } as Record<string, string>)[f] ?? 'humans'}`;
  }

  private showTip(n: MapNode, x: number, y: number): void {
    this.tip.setText(t(`node.${n.type}`)).setPosition(x, y).setVisible(true);
  }

  private travel(n: MapNode): void {
    if (this.busy) return;
    const r = run();
    if (n.type !== 'event' && n.type !== 'shop' && n.type !== 'rest' && n.type !== 'treasure' && n.type !== 'shrine'
      && !r.army.some((s) => count(s) > 0)) { toast(this, t('map.noArmy')); return; }
    this.busy = true;
    this.tip.setVisible(false);
    playSfx(this, 'ui_node_select');
    const tx = px(n), ty = py(n) + 10;
    this.token.setFlipX(tx < this.token.x);
    this.token.play(`${this.walkKey()}_anim`);
    const dist = Math.hypot(tx - this.token.x, ty - this.token.y);
    this.cameras.main.pan(MAP_X + MAP_W / 2, Phaser.Math.Clamp(ty - 150, this.scale.height / 2, MAP_H - this.scale.height / 2), dist * 3 + 300);
    this.tweens.add({
      targets: this.token, x: tx, y: ty, duration: dist * 3 + 300, ease: 'Sine.inOut',
      onComplete: () => {
        this.token.stop(); this.token.setFrame(0);
        r.currentNode = n.id;
        r.visited.push(n.id);
        save();
        this.time.delayedCall(250, () => this.enter(n));
      },
    });
  }

  private enter(n: MapNode): void {
    switch (n.type) {
      case 'battle': case 'elite': case 'boss': {
        // v0.22.3: the battle counts as open until it is won/lost – a reload starts it again (same enemies)
        const enemy = buildEnemy(n);
        run().pendingNode = { node: n.id, kind: 'battle', enemy };
        const cfg = battleConfig(n, enemy);
        save();
        this.scene.start('Battle', { config: cfg });
        break;
      }
      case 'event': {
        const g = rng();
        const seen = new Set(run().seenEvents ?? []);
        const pool = EVENT_IDS.filter((e) => !seen.has(e));
        const id = g.pick(pool.length ? pool : EVENT_IDS);
        commitRng(g);
        (run().seenEvents ??= []).push(id);
        run().pendingNode = { node: n.id, kind: 'event', eventId: id };
        save();
        this.scene.start('Node', { kind: 'event', eventId: id });
        break;
      }
      default:
        if (n.type === 'rest' || n.type === 'shrine') { run().pendingNode = { node: n.id, kind: n.type }; save(); }
        this.scene.start('Node', { kind: n.type });
    }
  }
}
