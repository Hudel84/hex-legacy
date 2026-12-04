// Talent choices outside the reward screen, then back to the map:
// - the upgrade of a talent rank (start talent of a new run, old saves that got their start talent in v0.16, reloads)
// - level-ups from experience found in events (v0.23, RunState.pendingLevels): the same choice as after a battle.
import Phaser from 'phaser';
import { t } from '../core/i18n';
import { playSfx, playMusic, mapMusic } from '../core/audio';
import { img, loadRunUi } from '../core/assets';
import {
  run, save, rankUpgrades, chooseTalentUpgrade, rng, commitRng, levelUpOptions, takeThemeRank, themeRank, applyBoon, magicGrowth,
} from '../run/state';
import { perkCard, loadPerkIcons } from '../ui/perkUi';
import { themeName, rankLabel, rankLines, levelOptionCard } from '../ui/talentUi';
import { loadSpellIcons, spellName } from '../ui/spellUi';
import { titleStyle, textStyle } from '../ui/widgets';
import { Button, toast } from '../ui/Button';

export class TalentScene extends Phaser.Scene {
  private busy = false;

  constructor() { super('Talent'); }

  preload(): void {
    loadRunUi(this);
    loadPerkIcons(this);
    loadSpellIcons(this);
    img(this, 'ui_victory_screen', 'ui/screens/ui_victory_screen.webp');
  }

  create(): void {
    const { width: w, height: h } = this.scale;
    const r = run();
    this.busy = false;
    const pt = r.pendingTalent;
    const levels = r.pendingLevels ?? 0;
    if (!pt && levels <= 0) { this.scene.start('Map'); return; }
    playMusic(this, mapMusic(r.act));
    this.add.image(w / 2, h / 2, 'ui_victory_screen').setDisplaySize(w, h);
    this.add.rectangle(0, 0, w, h, 0x000000, 0.6).setOrigin(0);
    if (pt) { this.rankUpgrade(pt); return; }
    this.levelUp(levels);
  }

  /** The upgrade of the rank just gained: one of three, rank 3 one of two legendary ones. */
  private rankUpgrade(pt: { theme: string; rank: number }): void {
    const { width: w } = this.scale;
    const r = run();
    this.add.text(w / 2, 100, `${themeName(pt.theme)} · ${rankLabel(pt.rank)}`, titleStyle(56)).setOrigin(0.5);
    this.add.text(w / 2, 168, rankLines(pt.theme, pt.rank).join('  ·  '), { ...textStyle(22, '#9fd0ff', true), align: 'center', wordWrap: { width: 1500 } }).setOrigin(0.5);
    this.add.text(w / 2, 232, t(pt.rank === 1 && r.level === 1 ? 'talent.startChoose' : pt.rank === 3 ? 'talent.chooseLegendary' : 'talent.chooseUpgrade'), textStyle(30)).setOrigin(0.5);
    const opts = rankUpgrades(pt.theme, pt.rank);
    opts.forEach((p, i) => {
      this.add.existing(perkCard(this, w / 2 + (i - (opts.length - 1) / 2) * 360, 610, p, () => {
        if (this.busy) return;
        this.busy = true;
        chooseTalentUpgrade(p.id);
        save();
        playSfx(this, 'ui_equip');
        this.scene.restart();   // more level-ups waiting? Otherwise back to the map.
      }));
    });
  }

  /** A level gained outside a battle (event experience, v0.23): new rank, new theme or a boon. */
  private levelUp(levels: number): void {
    const { width: w } = this.scale;
    const r = run();
    const lvl = r.level - levels + 1;
    playSfx(this, 'ui_levelup');
    this.add.text(w / 2, 120, t('reward.levelUp', { n: lvl }), titleStyle(60)).setOrigin(0.5);
    // every level: +5 leadership, every second level also +1 spell power or knowledge (already given by gainXp)
    const growth = magicGrowth(lvl);
    this.add.text(w / 2, 188, growth ? t('reward.levelStats', { stat: t(`stat.${growth}`) }) : t('reward.levelLead'), textStyle(26, '#9fd0ff', true)).setOrigin(0.5);
    this.add.text(w / 2, 238, t('reward.chooseTalent'), textStyle(30)).setOrigin(0.5);
    const g = rng();
    const opts = levelUpOptions(g);
    commitRng(g);
    const done = () => { r.pendingLevels = Math.max(0, (r.pendingLevels ?? 1) - 1); };
    // Oracle (city): roll new level-up choices a few times per run
    if ((r.rerolls ?? 0) > 0 && opts.some((o) => o.kind === 'new')) {
      this.add.existing(new Button(this, w / 2, 1010, t('talent.reroll', { n: r.rerolls ?? 0 }), {
        width: 380, fontSize: 24, onClick: () => { r.rerolls = (r.rerolls ?? 1) - 1; save(); this.scene.restart(); },
      }));
    }
    const gap = opts.length > 3 ? 330 : 360;
    opts.forEach((o, i) => {
      const x = w / 2 + (i - (opts.length - 1) / 2) * gap;
      const cur = o.kind === 'boon' ? 0 : themeRank(o.theme);
      this.add.existing(levelOptionCard(this, x, 620, o, cur, () => {
        if (this.busy) return;
        this.busy = true;
        playSfx(this, 'ui_talent_pick');
        if (o.kind === 'boon') { applyBoon(o.boon); done(); save(); this.scene.restart(); return; }
        const before = new Set((r.spells ?? []).map((s) => s.id));
        takeThemeRank(o.theme);   // sets pendingTalent: its upgrade comes next
        done();
        save();
        const learned = (r.spells ?? []).find((s) => !before.has(s.id));
        if (learned) toast(this, t('talent.spellLearned', { spell: spellName(learned.id) }));
        this.time.delayedCall(learned ? 900 : 0, () => this.scene.restart());
      }));
    });
  }
}
