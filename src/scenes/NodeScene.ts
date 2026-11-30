import Phaser from 'phaser';
import { t } from '../core/i18n';
import { COLOR, FONT_BODY } from '../core/theme';
import { playSfx, playMusic } from '../core/audio';
import { img, sfx, loadRunUi, loadPortrait } from '../core/assets';

const NODE_MUSIC: Record<string, string> = { shop: 'mus_shop', rest: 'mus_rest', event: 'mus_event', treasure: 'mus_event', shrine: 'mus_event' };
import {
  run, save, addLeadership, applyBoon, BOONS, rng, commitRng, MAX_UNIT_LEVEL, MAX_SLOTS, nodeById, rebalance, unitDef, type ArmySlot, heroTotals,
} from '../run/state';
import { eventById, type EventOutcome } from '../run/events';
import { buildEnemy, battleConfig, globalFloor } from '../run/encounters';
import { ArmyPanel } from '../ui/ArmyPanel';
import { bonus } from '../meta/meta';
import { ASC, ascOf } from '../run/ascension';
import { addLoot, lootFor, owner, grantPerk, learnSpell, spellReward, perkFactor } from '../run/state';
import { rollItem, rollConsumable, sellPrice, ITEM_PRICE, ITEMS, CONSUMABLES, RARITY_COLOR, BAG_SIZE, STAT_KEYS, itemIconKey, itemIconPath, itemStats, setCounts, type ItemInst } from '../run/items';
import { rollShop, refreshPrice, type ShopStock } from '../run/shop';
import { stashItem, slotsFor, bagFull, beltFull, addConsumable, sellItem, addToBag, heroFaction } from '../run/state';
import { holdInfo } from '../core/touch';
import { itemName, itemInfo, itemInfoBlock, itemIcon, consumableIcon, consumableName, consumableDesc, rarityName, loadItemAssets } from '../ui/itemUi';
import { loadSpellIcons, spellName } from '../ui/spellUi';
import { openUpgradeChoice, levelLabel, roleName, upgradeName } from '../ui/upgradeUi';
import { roleOf } from '../run/upgrades';
import { levelUpUnit } from '../run/state';
import { offer, perkById, artifactPrice, perkIconKey, perkIconPath } from '../run/perks';
import { perkLines, rarityLabel, tooltip, RARITY_COLOR as PERK_RARITY_COLOR } from '../ui/perkUi';
import { panel, titleStyle, inkStyle, textStyle, fitWidth, stat } from '../ui/widgets';
import { Button } from '../ui/Button';

type Kind = 'shop' | 'rest' | 'treasure' | 'shrine' | 'event';

interface Opt { label: string; hint?: string; price?: number; enabled?: boolean; action: () => void; }

const BG: Record<Exclude<Kind, 'event'>, string> = {
  shop: 'ui_node_shop_bg', rest: 'ui_node_rest_bg', treasure: 'ui_node_treasure_bg', shrine: 'ui_node_shrine_bg',
};

/** Shop discount: Marketplace (city) + Gold talent, max. 60 %. */
const shopDiscount = (): number => Math.min(0.6, bonus.shopDiscount() + perkFactor('discount'));
/** Price factor: discounts, and ascension 6 (hard times: +25 %). */
const priceMult = (): number => (1 - shopDiscount()) * ASC.shop(ascOf(run()));

export class NodeScene extends Phaser.Scene {
  private kind: Kind = 'shop';
  private eventId = '';
  private box!: Phaser.GameObjects.Container;
  private armyPanel!: ArmyPanel;
  private stock: ShopStock | null = null;
  private refreshes = 0;

  constructor() { super('Node'); }

  init(data: { kind: Kind; eventId?: string }): void {
    this.kind = data.kind;
    this.eventId = data.eventId ?? '';
    this.stock = null;
    this.refreshes = 0;
    this.touchSel = '';
  }

  preload(): void {
    loadRunUi(this);
    ArmyPanel.preload(this);
    loadSpellIcons(this);
    if (this.kind === 'shop') loadItemAssets(this, []);
    if (this.kind === 'event') {
      const ev = eventById(this.eventId);
      img(this, ev.image, `events/${ev.image}.webp`);
    } else {
      img(this, BG[this.kind], `ui/screens/${BG[this.kind]}.webp`);
    }
    const mus = NODE_MUSIC[this.kind];
    if (mus) sfx(this, mus, `audio/music/${mus}.ogg`);
  }

  create(): void {
    const { width: w, height: h } = this.scale;
    if (NODE_MUSIC[this.kind]) playMusic(this, NODE_MUSIC[this.kind]);
    if (this.kind === 'event') {
      const ev = eventById(this.eventId);
      const bg = this.add.image(w / 2, h / 2, ev.image).setDisplaySize(w, h).setAlpha(0.35);
      void bg;
      this.add.rectangle(0, 0, w, h, 0x000000, 0.45).setOrigin(0);
      const pic = this.add.image(765, 480, ev.image);
      pic.setScale(690 / pic.width);
      const fr = this.add.graphics();
      fr.lineStyle(6, 0xb8862c, 1).strokeRect(pic.x - pic.displayWidth / 2, pic.y - pic.displayHeight / 2, pic.displayWidth, pic.displayHeight);
    } else {
      this.add.image(w / 2, h / 2, BG[this.kind]).setDisplaySize(w, h);
      this.add.rectangle(0, 0, w, h, 0x000000, 0.2).setOrigin(0);
    }
    this.armyPanel = new ArmyPanel(this, 10, 20);
    this.box = this.add.container(0, 0);
    this.cameras.main.fadeIn(250);
    playMusic(this, 'mus_map_act1');

    // back from the hero screen: the backpack/equipment may have changed
    this.events.on(Phaser.Scenes.Events.RESUME, () => { if (this.kind === 'shop' && this.stock) this.drawShop(); });
    // touch: tapping elsewhere closes the details
    this.input.on(Phaser.Input.Events.POINTER_DOWN, (p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
      if (p.wasTouch && !over.length) { this.hideTip(); this.touchSel = ''; }
    });
    switch (this.kind) {
      case 'shop': this.shop(); break;
      case 'rest': this.rest(); break;
      case 'treasure': this.treasure(); break;
      case 'shrine': this.shrine(); break;
      case 'event': this.event(); break;
    }
  }

  // ---------- generic layout ----------

  private show(title: string, text: string, opts: Opt[]): void {
    this.box.removeAll(true);
    const ev = this.kind === 'event';
    const x = ev ? 1500 : 1320, W = ev ? 760 : 820;
    const H = 980;
    this.box.add(panel(this, x, 540, W, H, 'ui_panel_parchment', 60));
    this.box.add(this.add.text(x, 110, title, { ...titleStyle(40, '#4a2c10'), stroke: '#00000000', strokeThickness: 0 }).setOrigin(0.5));
    const body = this.add.text(x, 170, text, { ...inkStyle(28), color: '#2b1a0c', align: 'center', wordWrap: { width: W - 120 }, lineSpacing: 4 }).setOrigin(0.5, 0);
    this.box.add(body);
    let y = Math.max(300, 170 + body.height + 30);
    const need = opts.reduce((a, o) => a + (o.hint ? 112 : 84), 0);
    const squeeze = Math.min(1, (1010 - y) / need);
    for (const o of opts) {
      const row = this.optionRow(x, y, W - 110, o);
      if (squeeze < 1) row.setScale(1, Math.max(0.82, squeeze));
      this.box.add(row);
      y += (o.hint ? 112 : 84) * squeeze;
    }
    this.armyPanel.refresh();
  }

  private optionRow(x: number, y: number, w: number, o: Opt): Phaser.GameObjects.Container {
    const enabled = o.enabled !== false;
    const h = o.hint ? 98 : 70;
    const c = this.add.container(x, y + h / 2);
    const g = this.add.graphics();
    const draw = (hover: boolean) => {
      g.clear();
      g.fillStyle(enabled ? (hover ? 0x5a3a1e : 0x3b2614) : 0x2a221b, enabled ? 0.92 : 0.8).fillRoundedRect(-w / 2, -h / 2, w, h, 12);
      g.lineStyle(3, hover ? 0xf3d48a : enabled ? 0x8a6a2b : 0x5a4a3a, 1).strokeRoundedRect(-w / 2, -h / 2, w, h, 12);
    };
    draw(false);
    c.add(g);
    const lb = this.add.text(-w / 2 + 22, o.hint ? -h / 2 + 10 : 0, o.label, {
      fontFamily: FONT_BODY, fontSize: '26px', fontStyle: '700', color: enabled ? COLOR.gold : '#b3a58a',
    }).setOrigin(0, o.hint ? 0 : 0.5);
    if (lb.width > w - 170) lb.setScale((w - 170) / lb.width);
    c.add(lb);
    if (o.hint) {
      // with a large text setting the hint shrinks until it fits into the row
      const top = lb.y + lb.displayHeight;
      for (let size = 20; size >= 11; size--) {
        const ht = this.add.text(-w / 2 + 22, top, o.hint, {
          fontFamily: FONT_BODY, fontSize: `${size}px`, color: enabled ? '#e8dcc0' : '#a89a80', wordWrap: { width: w - 170 },
        });
        if (top + ht.height <= h / 2 - 4 || size === 11) { c.add(ht); break; }
        ht.destroy();
      }
    }
    if (o.price !== undefined) {
      const gi = this.add.image(w / 2 - 105, 0, 'icon_gold'); gi.setScale(34 / gi.width);
      c.add(gi);
      c.add(this.add.text(w / 2 - 82, 0, String(o.price), { fontFamily: FONT_BODY, fontSize: '28px', fontStyle: '700', color: enabled ? '#ffe9a8' : '#e07a6a' }).setOrigin(0, 0.5));
    }
    c.setSize(w, h);
    if (enabled) {
      c.setInteractive({ useHandCursor: true });
      c.on('pointerover', () => { draw(true); playSfx(this, 'ui_hover'); });
      c.on('pointerout', () => draw(false));
      c.on('pointerup', () => { playSfx(this, 'ui_click'); o.action(); });
    }
    return c;
  }

  private leaveOpt(label = t('node.leave')): Opt {
    return { label, action: () => this.leave() };
  }

  /** The node is done: a reload no longer opens it again. */
  private settle(): void { delete run().pendingNode; }

  private leave(): void {
    this.settle();
    save();
    this.cameras.main.fadeOut(200);
    this.time.delayedCall(210, () => this.scene.start('Map'));
  }

  private result(title: string, text: string): void {
    this.settle();
    save();
    this.show(title, text, [this.leaveOpt(t('common.continue'))]);
  }

  /** Let the player choose one of the army slots (for upgrades). */
  private chooseSlot(title: string, filter: (s: ArmySlot) => boolean, then: (s: ArmySlot) => void, back: () => void, price?: (s: ArmySlot) => number, replace = false): void {
    const r = run();
    const opts: Opt[] = r.army.map((s) => ({
      label: `${t(`unit.${s.unitId}`)}  ${levelLabel(s)}`,
      hint: replace ? `${roleName(roleOf(unitDef(s.unitId)))} · ${t('shop.replaceHint', { n: s.level })}`
        : s.level < MAX_UNIT_LEVEL ? `${roleName(roleOf(unitDef(s.unitId)))} · ${t('node.upgradeHint')}` : t('node.maxLevel'),
      price: price?.(s),
      enabled: filter(s),
      action: () => then(s),
    }));
    opts.push({ label: t('common.back'), action: back });
    this.show(title, t(replace ? 'shop.replaceText' : 'node.chooseUnit'), opts);
  }

  // ---------- shop (v0.22, Ben 30.11.: graphical, 4 items + 2 artifacts + 2 consumables, refresh, compare) ----------

  private floor(): number { const r = run(); return globalFloor(r.currentNode !== null ? nodeById(r.currentNode).floor : 0); }

  /** Roll new goods (first visit or "refresh"); then load the pictures and draw. */
  private rollStock(): void {
    const g = rng();
    this.stock = rollShop(g, this.floor(), owner());
    commitRng(g);
  }

  private shop(): void {
    if (!this.stock) this.rollStock();
    const s = this.stock!;
    const keys: [string, string][] = [];
    for (const it of s.items) if (it) keys.push([itemIconKey(it.id), itemIconPath(it.id)]);
    for (const a of s.arts) if (a) { const p = perkById(a); keys.push([perkIconKey(p), perkIconPath(p)]); }
    for (const it of run().bag ?? []) keys.push([itemIconKey(it.id), itemIconPath(it.id)]);
    for (const it of Object.values(run().equip ?? {})) if (it) keys.push([itemIconKey(it.id), itemIconPath(it.id)]);
    const missing = keys.filter(([k]) => !this.textures.exists(k));
    if (!missing.length) { this.drawShop(); return; }
    for (const [k, p] of missing) this.load.image(k, `assets/${p}`);
    this.load.once(Phaser.Loader.Events.COMPLETE, () => this.drawShop());
    this.load.start();
  }

  /** Touch: the first tap on a card shows its details, the second one buys/sells (key = what was tapped). */
  private touchSel = '';
  private secondTap(p: Phaser.Input.Pointer | undefined, key: string): boolean {
    if (!p?.wasTouch) return true;
    if (this.touchSel === key) { this.touchSel = ''; return true; }
    this.touchSel = key;
    return false;
  }

  private drawShop(): void {
    const r = run();
    const s = this.stock!;
    this.hideTip();
    this.box.removeAll(true);
    const disc = priceMult();
    const cx = 1160, W = 1460;
    // header: title, merchant line, gold
    const head = this.add.graphics();
    head.fillStyle(0x140d08, 0.82).fillRoundedRect(cx - W / 2, 18, W, 130, 16).lineStyle(3, 0x8a6a2b, 1).strokeRoundedRect(cx - W / 2, 18, W, 130, 16);
    this.box.add(head);
    this.box.add(this.add.text(cx, 62, t('node.shop'), titleStyle(46)).setOrigin(0.5));
    this.box.add(fitWidth(this.add.text(cx, 112, t('shop.text2'), { ...textStyle(22, '#e8dcc0'), fontStyle: 'italic' }).setOrigin(0.5), W - 420));
    this.box.add(stat(this, cx + W / 2 - 170, 82, 'icon_gold', String(r.gold), 34));
    // body
    const body = this.add.graphics();
    body.fillStyle(0x140d08, 0.78).fillRoundedRect(cx - W / 2, 162, W, 900, 16).lineStyle(3, 0x8a6a2b, 1).strokeRoundedRect(cx - W / 2, 162, W, 900, 16);
    this.box.add(body);
    const col = (i: number) => cx + (i - 1.5) * 350;
    const label = (x: number, y: number, text: string, maxW = 660) => this.box.add(fitWidth(this.add.text(x, y, text, textStyle(26, COLOR.gold, true)).setOrigin(0, 0.5), maxW));

    // row 1: equipment
    label(cx - W / 2 + 40, 200, t('shop.rowGear'));
    s.items.forEach((it, i) => {
      const x = col(i), y = 375;
      if (!it) { this.box.add(this.soldCard(x, y)); return; }
      const d = ITEMS[it.id];
      const cost = Math.round(ITEM_PRICE[d.rarity] * disc);
      const room = slotsFor(it).some((k) => !r.equip?.[k]) || !bagFull();
      const why = !room ? t('shop.bagFull') : r.gold < cost ? '' : undefined;
      const c = this.goodsCard(x, y, {
        icon: itemIcon(this, 0, -62, it, 132), title: itemName(it.id), color: RARITY_COLOR[d.rarity],
        sub: `${t(`itemSlot.${d.slot}`)} · ${rarityName(d.rarity)}`, price: cost, ok: why === undefined, why,
        frame: Phaser.Display.Color.HexStringToColor(RARITY_COLOR[d.rarity]).color,
        onTip: () => this.itemTip(it, x, y + 160, 'below'),
        onBuy: () => {
          r.gold -= cost;
          const res = stashItem(it);
          s.items[i] = null;
          playSfx(this, 'ui_buy'); save();
          this.drawShop();
          this.toast(x, y, t(res.where === 'equipped' ? 'shop.equipped' : 'shop.toBag'));
        },
      });
      this.box.add(c);
    });

    // row 2: artifacts | potions and scrolls
    label(cx - W / 2 + 40, 560, t('shop.rowArtifacts'));
    label(col(2) - 160, 560, t('shop.rowConsumables'));
    s.arts.forEach((a, i) => {
      const x = col(i), y = 735;
      if (!a) { this.box.add(this.soldCard(x, y)); return; }
      const p = perkById(a);
      const cost = Math.round(artifactPrice(p) * disc);
      const ic = this.add.container(0, -62);
      const bg = this.add.graphics();
      bg.fillStyle(0x1d1230, 0.95).fillRoundedRect(-66, -66, 132, 132, 14).lineStyle(3, 0x9a6ad0, 1).strokeRoundedRect(-66, -66, 132, 132, 14);
      const im = this.add.image(0, 0, perkIconKey(p)); im.setScale(120 / Math.max(im.width, im.height));
      ic.add([bg, im]);
      this.box.add(this.goodsCard(x, y, {
        icon: ic, title: t(`perk.${p.id}`), color: PERK_RARITY_COLOR[p.cursed ? 'cursed' : p.rarity], sub: `${t('kind.artifact')} · ${rarityLabel(p)}`,
        price: cost, ok: r.gold >= cost, why: r.gold >= cost ? undefined : '', frame: 0x9a6ad0,
        onTip: () => this.textTip(t(`perk.${p.id}`), PERK_RARITY_COLOR[p.cursed ? 'cursed' : p.rarity], perkLines(p), x, y - 160, 'above'),
        onBuy: () => { r.gold -= cost; grantPerk(p.id); s.arts[i] = null; playSfx(this, 'ui_buy'); save(); this.drawShop(); this.toast(x, y, t('shop.artifactTaken')); },
      }));
    });
    s.cons.forEach((id, i) => {
      const x = col(i + 2), y = 735;
      if (!id) { this.box.add(this.soldCard(x, y)); return; }
      const cost = Math.round(CONSUMABLES[id].price * disc);
      const why = beltFull() ? t('shop.beltFull') : r.gold < cost ? '' : undefined;
      this.box.add(this.goodsCard(x, y, {
        icon: consumableIcon(this, 0, -62, id, 120), title: consumableName(id), color: '#efe3c8', sub: t(`shop.kind.${CONSUMABLES[id].kind}`),
        price: cost, ok: why === undefined, why, frame: 0x9a7a4a,
        onTip: () => this.textTip(consumableName(id), '#f3d48a', [consumableDesc(id, heroTotals(r).power)], x, y - 160, 'above'),
        onBuy: () => { r.gold -= cost; addConsumable(id); s.cons[i] = null; playSfx(this, 'ui_buy'); save(); this.drawShop(); this.toast(x, y, t('shop.toBelt')); },
      }));
    });

    // row 3: backpack to sell | refresh | leave
    label(cx - W / 2 + 40, 935, t('shop.rowSell'), 520);
    const bag = r.bag ?? [];
    for (let i = 0; i < BAG_SIZE; i++) {
      const x = cx - W / 2 + 90 + i * 118, y = 1000;
      const it = bag[i];
      if (!it) {
        const e = this.add.graphics();
        e.lineStyle(2, 0x5a4a3a, 1).strokeRoundedRect(x - 46, y - 46, 92, 92, 10);
        this.box.add(e);
        continue;
      }
      const ic = itemIcon(this, x, y - 6, it, 84);
      const pr = this.add.text(x, y + 42, `+${sellPrice(it)}`, textStyle(19, '#ffe9a8', true)).setOrigin(0.5);
      ic.setInteractive({ useHandCursor: true });
      holdInfo(ic);
      ic.on('pointerover', () => { ic.setScale(1.08); this.itemTip(it, x, y - 70, 'above', true); });
      ic.on('pointerout', (p: Phaser.Input.Pointer) => { ic.setScale(1); if (!p.wasTouch) this.hideTip(); });
      ic.on('pointerup', (p: Phaser.Input.Pointer) => {
        if (!this.secondTap(p, `sell${it.uid}`)) return;
        const g = sellItem(it.uid); playSfx(this, 'ui_coins'); save(); this.drawShop(); this.toast(x, y - 40, `+${g}`);
      });
      this.box.add([ic, pr]);
    }
    if (!bag.length) this.box.add(this.add.text(cx - W / 2 + 40, 1045, t('shop.bagEmpty'), textStyle(17, '#a89a80')).setOrigin(0, 0.5));
    const rp = Math.round(refreshPrice(this.refreshes) * disc);
    const ref = new Button(this, 1300, 1000, t('shop.refresh', { n: rp }), {
      width: 380, fontSize: 28, onClick: () => {
        if (run().gold < rp) { playSfx(this, 'ui_error'); return; }
        run().gold -= rp; this.refreshes++;
        this.rollStock(); save(); playSfx(this, 'ui_coins');
        this.shop();
      },
    });
    ref.setEnabled(r.gold >= rp);
    tooltip(this, ref, t('shop.refreshTitle'), [t('shop.refreshHint')]);
    this.box.add(this.add.existing(ref));
    this.box.add(this.add.existing(new Button(this, 1690, 1000, t('node.leave'), { width: 340, fontSize: 30, onClick: () => this.leave() })));
    this.armyPanel.refresh();
  }

  /** One thing for sale: picture, name, kind, price; hover = details, click = buy. */
  private goodsCard(x: number, y: number, o: {
    icon: Phaser.GameObjects.Container; title: string; color: string; sub: string; price: number; ok: boolean; why?: string;
    frame: number; onTip: () => void; onBuy: () => void;
  }): Phaser.GameObjects.Container {
    const w = 320, h = 300;
    const c = this.add.container(x, y);
    const g = this.add.graphics();
    const draw = (hover: boolean) => {
      g.clear();
      g.fillStyle(hover ? 0x3b2614 : 0x24170c, 0.95).fillRoundedRect(-w / 2, -h / 2, w, h, 14);
      g.lineStyle(hover ? 4 : 3, hover ? 0xf3d48a : o.frame, o.ok || hover ? 1 : 0.6).strokeRoundedRect(-w / 2, -h / 2, w, h, 14);
    };
    draw(false);
    c.add([g, o.icon]);
    c.add(fitWidth(this.add.text(0, 30, o.title, textStyle(24, o.color, true)).setOrigin(0.5), w - 24));
    c.add(fitWidth(this.add.text(0, 62, o.sub, textStyle(18, '#c9b896')).setOrigin(0.5), w - 24));
    // price, or why it can't be bought
    const gi = this.add.image(-34, 112, 'icon_gold'); gi.setScale(34 / gi.width);
    const pt = this.add.text(-12, 112, String(o.price), textStyle(28, o.ok ? '#ffe9a8' : '#e07a6a', true)).setOrigin(0, 0.5);
    const pw = gi.displayWidth + 8 + pt.width;
    gi.x = -pw / 2 + gi.displayWidth / 2; pt.x = gi.x + gi.displayWidth / 2 + 8;
    c.add([gi, pt]);
    if (o.why) c.add(fitWidth(this.add.text(0, 87, o.why, textStyle(17, '#e07a6a', true)).setOrigin(0.5), w - 24));
    if (!o.ok) o.icon.setAlpha(0.75);
    c.setSize(w, h).setInteractive({ useHandCursor: o.ok });
    holdInfo(c);
    c.on('pointerover', () => { draw(true); playSfx(this, 'ui_hover'); o.onTip(); });
    c.on('pointerout', (p: Phaser.Input.Pointer) => { draw(false); if (!p.wasTouch) this.hideTip(); });
    c.on('pointerup', (p: Phaser.Input.Pointer) => {
      if (!o.ok) { playSfx(this, 'ui_error'); return; }
      if (!this.secondTap(p, `${x},${y}`)) return;
      o.onBuy();
    });
    return c;
  }

  private soldCard(x: number, y: number): Phaser.GameObjects.Container {
    const c = this.add.container(x, y);
    const g = this.add.graphics();
    g.lineStyle(2, 0x5a4a3a, 1).strokeRoundedRect(-160, -150, 320, 300, 14);
    c.add([g, this.add.text(0, 0, t('shop.sold'), textStyle(24, '#7a6a55', true)).setOrigin(0.5)]);
    return c;
  }

  private toast(x: number, y: number, text: string): void {
    const tx = this.add.text(x, y, text, { ...textStyle(26, '#ffe9a8', true), stroke: '#000', strokeThickness: 5 }).setOrigin(0.5).setDepth(9600);
    this.tweens.add({ targets: tx, y: y - 60, alpha: 0, delay: 700, duration: 700, onComplete: () => tx.destroy() });
  }

  // ---------- details on hover ----------

  private tip?: Phaser.GameObjects.Container;
  private hideTip(): void { this.tip?.destroy(); this.tip = undefined; }

  /** Place a tooltip box (w × h) at the anchor: centred on x, below or above y, kept on screen. */
  private placeTip(c: Phaser.GameObjects.Container, w: number, h: number, x: number, y: number, where: 'above' | 'below'): void {
    const px = Phaser.Math.Clamp(x - w / 2, 420, this.scale.width - w - 10);
    let py = where === 'below' ? y : y - h;
    py = Phaser.Math.Clamp(py, 10, this.scale.height - h - 10);
    c.setPosition(px, py).setDepth(9500);
    this.tip = c;
  }

  private tipBox(w: number, h: number): Phaser.GameObjects.Graphics {
    const bg = this.add.graphics();
    bg.fillStyle(0x140d08, 0.97).fillRoundedRect(0, 0, w, h, 12).lineStyle(3, 0x8a6a2b, 1).strokeRoundedRect(0, 0, w, h, 12);
    return bg;
  }

  private textTip(title: string, color: string, lines: string[], x: number, y: number, where: 'above' | 'below'): void {
    this.hideTip();
    const c = this.add.container(0, 0);
    const tt = this.add.text(18, 14, title, { ...textStyle(26, color, true), wordWrap: { width: 480 } });
    const tx = this.add.text(18, 20 + tt.height, lines.join('\n'), { ...textStyle(21, '#efe3c8'), wordWrap: { width: 480 }, lineSpacing: 3 });
    const w = Math.max(tt.width, tx.width) + 36, h = tt.height + tx.height + 36;
    c.add([this.tipBox(w, h), tt, tx]);
    this.placeTip(c, w, h, x, y, where);
  }

  /**
   * Item details next to what the hero wears in that place, with the change of the hero's values.
   * `owned`: an item from the backpack (sell row) – compared the same way.
   */
  private itemTip(it: ItemInst, x: number, y: number, where: 'above' | 'below', owned = false): void {
    this.hideTip();
    const r = run();
    const fac = heroFaction();
    const eqList = Object.values(r.equip ?? {}).filter((e): e is ItemInst => !!e);
    const sets = setCounts(eqList);
    const places = slotsFor(it);
    // the item it would replace: a free place = nothing; rings: the weaker of the two
    const worn = places.map((k) => r.equip?.[k] ?? null);
    const free = worn.some((e) => !e);
    const sum = (e: ItemInst) => Object.values(itemStats(e, fac)).reduce((a, v) => a + (v ?? 0), 0);
    const replaced = free ? null : [...worn as ItemInst[]].sort((a, b) => sum(a) - sum(b))[0];
    const BW = 420;
    const c = this.add.container(0, 0);
    const col1 = this.add.container(18, 14);
    const h1 = itemInfoBlock(this, col1, 0, 30, BW, itemInfo(it, fac, ITEMS[it.id].set ? (sets[ITEMS[it.id].set!] ?? 0) + 1 : 0), 21);
    col1.add(this.add.text(0, 0, t(owned ? 'shop.tipOwned' : 'shop.tipOffer'), textStyle(19, '#a89a80', true)));
    const col2 = this.add.container(18 + BW + 30, 14);
    let h2 = 30;
    col2.add(this.add.text(0, 0, t('shop.tipWorn'), textStyle(19, '#a89a80', true)));
    // a free place (also the second ring place): nothing is replaced
    const shown = free ? [] : worn.filter((e): e is ItemInst => !!e);
    if (!shown.length) {
      col2.add(this.add.text(0, 30, t('shop.tipFree', { slot: t(`itemSlot.${ITEMS[it.id].slot}`) }), { ...textStyle(21, '#9fe39f'), wordWrap: { width: BW } }));
      h2 = 60;
    }
    for (const e of shown) {
      if (shown.length > 1 && e !== replaced) continue;   // two rings: show the one that would go
      h2 += itemInfoBlock(this, col2, 0, h2, BW, itemInfo(e, fac, ITEMS[e.id].set ? sets[ITEMS[e.id].set!] ?? 0 : 0), 21) + 8;
    }
    // change of the hero's values (attack, defence, spell power, knowledge, leadership)
    const a = itemStats(it, fac), b = replaced ? itemStats(replaced, fac) : {};
    const diff = STAT_KEYS.map((k) => [k, (a[k] ?? 0) - (b[k] ?? 0)] as const).filter(([, v]) => v !== 0);
    const top = Math.max(h1 + 30, h2) + 24;
    const line = this.add.graphics();
    line.lineStyle(2, 0x5a4a3a, 1).lineBetween(18, top, 18 + BW * 2 + 30, top);
    const parts = diff.map(([k, v]) => `${v > 0 ? '+' : '−'}${Math.abs(v)} ${t(`stat.${k}`)}`);
    const dt = this.add.text(18, top + 10, `${t('shop.tipChange')} ${parts.length ? parts.join(', ') : t('shop.tipNoChange')}`, {
      ...textStyle(22, '#efe3c8', true), wordWrap: { width: BW * 2 + 20 },
    });
    // colour each part: green better, red worse
    if (parts.length) {
      const good = diff.every(([, v]) => v > 0), bad = diff.every(([, v]) => v < 0);
      dt.setColor(good ? '#9fe39f' : bad ? '#e07a6a' : '#ffe9a8');
    }
    const note = this.add.text(18, top + 14 + dt.height, t('shop.tipNote'), { ...textStyle(17, '#a89a80'), wordWrap: { width: BW * 2 + 20 } });
    const w = BW * 2 + 66, h = top + 24 + dt.height + note.height;
    c.add([this.tipBox(w, h), col1, col2, line, dt, note]);
    this.placeTip(c, w, h, x, y, where);
  }

  private rest(): void {
    const r = run();
    this.show(t('node.rest'), t('rest.text'), [
      {
        label: t('rest.upgrade'), hint: t('rest.upgradeHint'), enabled: r.army.some((s) => s.level < MAX_UNIT_LEVEL),
        action: () => this.chooseSlot(t('rest.upgrade'), (s) => s.level < MAX_UNIT_LEVEL, (s) => {
          openUpgradeChoice(this, s, (up) => {
            levelUpUnit(s, up); playSfx(this, 'ui_equip');
            if (bonus.campLeadership()) addLeadership(bonus.campLeadership());
            this.result(t('node.rest'), t('rest.upgraded', { unit: t(`unit.${s.unitId}`), up: up ? upgradeName(up) : '' }));
          }, () => this.rest());
        }, () => this.rest()),
      },
      {
        label: t('rest.drill'), hint: t('rest.drillHint', { n: bonus.campDrill() }),
        action: () => { addLeadership(bonus.campDrill() + bonus.campLeadership()); playSfx(this, 'ui_levelup'); this.result(t('node.rest'), t('rest.drilled', { n: bonus.campDrill() + bonus.campLeadership() })); },
      },
    ]);
  }

  // ---------- treasure ----------

  private treasure(): void {
    const r = run();
    const g = rng();
    const gold = g.int(40, 70);
    const boon = g.next() < 0.5 ? g.pick(BOONS.filter((b) => b !== 'gold60')) : null;
    commitRng(g);
    r.gold += gold;
    if (boon) applyBoon(boon);
    addLoot(lootFor('treasure', 6));
    const g2 = rng();
    const art = g2.next() < 0.4 ? offer('artifact', 1, owner(), g2)[0] : undefined;
    commitRng(g2);
    if (art) grantPerk(art.id);
    const g3 = rng();
    const scroll = g3.next() < 0.35 ? spellReward(g3) : null;
    const item = g3.next() < 0.5 ? rollItem(g3, this.floor()) : null;
    const cons = g3.next() < 0.3 ? rollConsumable(g3) : null;
    commitRng(g3);
    const stash = item ? stashItem(item) : null;
    const consOk = cons ? addConsumable(cons) : false;
    if (cons && !consOk) r.gold += Math.round(CONSUMABLES[cons].price * 0.4);
    if (scroll) learnSpell(scroll.id);
    playSfx(this, 'ui_reward');
    save();
    const lvl = scroll ? r.spells?.find((x) => x.id === scroll.id)?.level ?? 1 : 1;
    const text = t('treasure.text', { gold }) + (boon ? `\n\n${t('treasure.boon', { boon: t(`boon.${boon}`) })}` : '')
      + (art ? `\n\n${t('treasure.artifact', { name: t(`perk.${art.id}`) })}\n${perkLines(art).join(' · ')}` : '')
      + (scroll ? `\n\n${t(scroll.kind === 'learn' ? 'treasure.spell' : 'treasure.spellUp', { spell: spellName(scroll.id), n: lvl })}` : '')
      + (item && stash ? `\n\n${t(`treasure.item_${stash.where}`, { name: itemName(item.id), n: stash.gold })}` : '')
      + (cons ? `\n${t(consOk ? 'treasure.cons' : 'treasure.consSold', { name: consumableName(cons) })}` : '');
    this.show(t('node.treasure'), text, [this.leaveOpt(t('common.continue'))]);
  }

  // ---------- shrine ----------

  private shrine(): void {
    const r = run();
    this.show(t('node.shrine'), t('shrine.text'), [
      {
        label: t('shrine.offer'), hint: t('shrine.offerHint'), price: 40, enabled: r.gold >= 40,
        action: () => { r.gold -= 40; r.atk += 1; r.def += 1; playSfx(this, 'ui_talent_pick'); this.result(t('node.shrine'), t('shrine.blessed')); },
      },
      {
        label: t('shrine.oath'), hint: t('shrine.oathHint'), enabled: r.leadership > 60,
        action: () => {
          r.leadership -= 15;
          const excess = r.army.reduce((a, s) => a + s.alloc, 0) - r.leadership;
          if (excess > 0) rebalance();
          r.atk += 3; playSfx(this, 'ui_talent_pick');
          this.result(t('node.shrine'), t('shrine.sworn'));
        },
      },
      this.leaveOpt(),
    ]);
  }

  // ---------- events ----------

  private event(): void {
    const r = run();
    const ev = eventById(this.eventId);
    this.show(t(`event.${ev.id}.title`), t(`event.${ev.id}.text`), ev.options.map((o) => ({
      label: t(o.key),
      hint: o.hint ? t(o.hint) : undefined,
      enabled: o.can ? o.can(r) : true,
      action: () => this.outcome(o.run(r)),
    })));
  }

  private outcome(o: EventOutcome): void {
    // forge (v0.20.7): the player picks the upgrade of the forged unit (before: a random one)
    const slot = o.upgrade ? run().army.find((s) => s.unitId === o.upgrade && s.level < MAX_UNIT_LEVEL) : undefined;
    if (slot) {
      openUpgradeChoice(this, slot, (up) => {
        levelUpUnit(slot, up); playSfx(this, 'ui_equip');
        this.outcome({ ...o, upgrade: undefined });
      });
      return;
    }
    const vars: Record<string, string | number> = {};
    for (const [k, v] of Object.entries(o.vars ?? {})) vars[k] = typeof v === 'string' && v.includes('.') ? t(v) : v;
    this.settle();
    save();
    const ev = eventById(this.eventId);
    if (o.battle) {
      const b = o.battle;
      this.show(t(`event.${ev.id}.title`), t(o.text, vars), [{
        label: t('event.toBattle'),
        action: () => {
          const node = nodeById(run().currentNode!);
          const cfg = battleConfig(node, buildEnemy({ ...node, type: 'battle' }, b.group), b.rewardMul);
          save();
          this.scene.start('Battle', { config: cfg });
        },
      }]);
      return;
    }
    this.show(t(`event.${ev.id}.title`), t(o.text, vars), [this.leaveOpt(t('common.continue'))]);
  }
}
