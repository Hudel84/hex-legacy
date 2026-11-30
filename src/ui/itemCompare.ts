// Item next to what the hero wears in that place, with the change of the hero's values (v0.22.0 shop,
// v0.22.2 also for the elite reward). Returns a box at (0, 0) and its size; the caller places and destroys it.
import Phaser from 'phaser';
import { t } from '../core/i18n';
import { run, slotsFor, heroFaction } from '../run/state';
import { ITEMS, STAT_KEYS, itemStats, setCounts, type ItemInst } from '../run/items';
import { itemInfo, itemInfoBlock } from './itemUi';
import { textStyle } from './widgets';

export function tipBox(scene: Phaser.Scene, w: number, h: number): Phaser.GameObjects.Graphics {
  const bg = scene.add.graphics();
  bg.fillStyle(0x140d08, 0.97).fillRoundedRect(0, 0, w, h, 12).lineStyle(3, 0x8a6a2b, 1).strokeRoundedRect(0, 0, w, h, 12);
  return bg;
}

/**
 * `label`: header of the left column (for sale / in the backpack / reward).
 * Free place (also the second ring place): "put on right away"; two rings worn: compared with the weaker one.
 */
export function itemCompare(scene: Phaser.Scene, it: ItemInst, label: string): { box: Phaser.GameObjects.Container; w: number; h: number } {
  const r = run();
  const fac = heroFaction();
  const eqList = Object.values(r.equip ?? {}).filter((e): e is ItemInst => !!e);
  const sets = setCounts(eqList);
  const worn = slotsFor(it).map((k) => r.equip?.[k] ?? null);
  const free = worn.some((e) => !e);
  const sum = (e: ItemInst) => Object.values(itemStats(e, fac)).reduce((a, v) => a + (v ?? 0), 0);
  const replaced = free ? null : [...worn as ItemInst[]].sort((a, b) => sum(a) - sum(b))[0];
  const BW = 420;
  const c = scene.add.container(0, 0);
  const col1 = scene.add.container(18, 14);
  const h1 = itemInfoBlock(scene, col1, 0, 30, BW, itemInfo(it, fac, ITEMS[it.id].set ? (sets[ITEMS[it.id].set!] ?? 0) + 1 : 0), 21);
  col1.add(scene.add.text(0, 0, label, textStyle(19, '#a89a80', true)));
  const col2 = scene.add.container(18 + BW + 30, 14);
  let h2 = 30;
  col2.add(scene.add.text(0, 0, t('shop.tipWorn'), textStyle(19, '#a89a80', true)));
  if (!replaced) {
    col2.add(scene.add.text(0, 30, t('shop.tipFree', { slot: t(`itemSlot.${ITEMS[it.id].slot}`) }), { ...textStyle(21, '#9fe39f'), wordWrap: { width: BW } }));
    h2 = 60;
  } else {
    h2 += itemInfoBlock(scene, col2, 0, h2, BW, itemInfo(replaced, fac, ITEMS[replaced.id].set ? sets[ITEMS[replaced.id].set!] ?? 0 : 0), 21) + 8;
  }
  // change of the hero's values (attack, defence, spell power, knowledge, leadership)
  const a = itemStats(it, fac), b = replaced ? itemStats(replaced, fac) : {};
  const diff = STAT_KEYS.map((k) => [k, (a[k] ?? 0) - (b[k] ?? 0)] as const).filter(([, v]) => v !== 0);
  const top = Math.max(h1 + 30, h2) + 24;
  const line = scene.add.graphics();
  line.lineStyle(2, 0x5a4a3a, 1).lineBetween(18, top, 18 + BW * 2 + 30, top);
  const parts = diff.map(([k, v]) => `${v > 0 ? '+' : '−'}${Math.abs(v)} ${t(`stat.${k}`)}`);
  const dt = scene.add.text(18, top + 10, `${t('shop.tipChange')} ${parts.length ? parts.join(', ') : t('shop.tipNoChange')}`, {
    ...textStyle(22, '#efe3c8', true), wordWrap: { width: BW * 2 + 20 },
  });
  // green: all better, red: all worse, gold: mixed
  if (parts.length) {
    const good = diff.every(([, v]) => v > 0), bad = diff.every(([, v]) => v < 0);
    dt.setColor(good ? '#9fe39f' : bad ? '#e07a6a' : '#ffe9a8');
  }
  const note = scene.add.text(18, top + 14 + dt.height, t('shop.tipNote'), { ...textStyle(17, '#a89a80'), wordWrap: { width: BW * 2 + 20 } });
  const w = BW * 2 + 66, h = top + 24 + dt.height + note.height;
  c.add([tipBox(scene, w, h), col1, col2, line, dt, note]);
  return { box: c, w, h };
}
