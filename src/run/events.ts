// Text events (all acts). Every option has a requirement check and an effect.
// v0.23 (Ben 04.12.): 20 more events, many give experience or gold; amounts grow with the act.
import {
  run, addLeadership, rng, commitRng, MAX_UNIT_LEVEL, applyBoon, BOONS, gainXp, addLoot, owner, grantPerk,
  spellReward, learnSpell, stashItem, addConsumable, heroTotals, nodeById, type RunState,
} from './state';
import { ASC, ascOf } from './ascension';
import { offer } from './perks';
import { rollItem, rollConsumable, CONSUMABLES, type ItemInst, type ItemRarity, type ItemSlot } from './items';
import { globalFloor } from './encounters';
import type { Res } from '../meta/meta';

/** Things found in an event (shown like a treasure). */
export interface EventFound {
  artifact?: string;
  item?: ItemInst; stash?: { where: 'equipped' | 'bag' | 'sold'; gold: number };
  spell?: { kind: 'learn' | 'upgrade'; id: string };
  cons?: { id: string; ok: boolean }[];
  loot?: Partial<Record<Res, number>>;
}

export interface EventOutcome {
  text: string;                       // i18n key
  vars?: Record<string, string | number>;
  battle?: { group: string; rewardMul: number };
  /** The player chooses the upgrade for this unit type's next level first (v0.20.7). */
  upgrade?: string;
  /** Experience gained (v0.23): level-ups are chosen on the way back to the map (RunState.pendingLevels). */
  xp?: number;
  levels?: number;
  found?: EventFound;
}
export interface EventOption {
  key: string;                        // i18n key of the label
  hint?: string;                      // i18n key of the small text under it
  /** Numbers for label and hint (they grow with the act). */
  vars?: (r: RunState) => Record<string, string | number>;
  can?: (r: RunState) => boolean;
  run: (r: RunState) => EventOutcome;
}
export interface GameEvent { id: string; image: string; options: EventOption[]; }

const leave: EventOption = { key: 'event.leave', run: () => ({ text: 'event.left' }) };

// ---------- amounts (v0.23) ----------

/** Later acts pay more: +25 % per act (like battle experience). */
const actK = (r: RunState): number => 1 + 0.25 * (r.act - 1);
/** Gold found or earned in an event (ascension 3: -25 %). */
export const evGold = (r: RunState, n: number): number => Math.round(n * actK(r) * ASC.gold(ascOf(r)));
/** Gold an event costs. */
export const evCost = (r: RunState, n: number): number => Math.round(n * actK(r));
/** Experience from an event (ascension 7: -20 %; the Hall of Fame bonus is added by gainXp). */
export const evXp = (r: RunState, n: number): number => Math.round(n * actK(r) * ASC.xp(ascOf(r)));
const pct = (p: number): number => Math.round(p * 100);
/** Win chance that grows with the hero's attack (incl. equipment), 15-90 %. */
const atkChance = (r: RunState, base: number): number => Math.max(0.15, Math.min(0.9, base + 0.04 * heroTotals(r).atk));

function giveXp(r: RunState, n: number): { xp: number; levels: number } {
  const ups = gainXp(n, r);
  if (ups > 0) r.pendingLevels = (r.pendingLevels ?? 0) + ups;
  return { xp: n, levels: ups };
}
const evFloor = (r: RunState): number => globalFloor(r.currentNode !== null ? nodeById(r.currentNode, r).floor : 0, r);
function findItem(r: RunState, min: ItemRarity = 'common', slot?: ItemSlot): EventFound {
  const g = rng(); const item = rollItem(g, evFloor(r), min, slot); commitRng(g);
  return { item, stash: stashItem(item, r) };
}
function findArtifact(r: RunState): string | undefined {
  const g = rng(); const a = offer('artifact', 1, owner(r), g)[0]; commitRng(g);
  if (a) grantPerk(a.id, r);
  return a?.id;
}
function findCons(r: RunState, n: number): { id: string; ok: boolean }[] {
  const g = rng(); const out: { id: string; ok: boolean }[] = [];
  for (let i = 0; i < n; i++) {
    const id = rollConsumable(g); const ok = addConsumable(id, r);
    if (!ok) r.gold += Math.round(CONSUMABLES[id].price * 0.4);
    out.push({ id, ok });
  }
  commitRng(g);
  return out;
}
/** Meta resources for the city (scaled like the battle loot). */
function cityLoot(r: RunState, o: Partial<Record<Res, number>>): Partial<Record<Res, number>> {
  const k = 1 + 0.5 * (r.act - 1);
  const out = Object.fromEntries(Object.entries(o).map(([x, v]) => [x, Math.round((v ?? 0) * k)])) as Partial<Record<Res, number>>;
  addLoot(out, r);
  return out;
}
const chance = (p: number): boolean => { const g = rng(); const w = g.next() < p; commitRng(g); return w; };

export const EVENTS: GameEvent[] = [
  {
    id: 'wounded_soldier', image: 'event_07_wounded_soldier',
    options: [
      { key: 'event.wounded_soldier.help', hint: 'event.wounded_soldier.helpHint', can: (r) => r.gold >= 25,
        run: (r) => { r.gold -= 25; addLeadership(15, r); return { text: 'event.wounded_soldier.helped' }; } },
      { key: 'event.wounded_soldier.rob', hint: 'event.wounded_soldier.robHint',
        run: (r) => { r.gold += 30; r.def = Math.max(0, r.def - 1); return { text: 'event.wounded_soldier.robbed' }; } },
      leave,
    ],
  },
  {
    id: 'wishing_well', image: 'event_13_wishing_well',
    options: [
      { key: 'event.wishing_well.coin', hint: 'event.wishing_well.coinHint', can: (r) => r.gold >= 30,
        run: (r) => {
          r.gold -= 30;
          const g = rng(); const b = g.pick(BOONS.filter((x) => x !== 'gold60')); commitRng(g);
          applyBoon(b, r);
          return { text: 'event.wishing_well.wish', vars: { boon: `boon.${b}` } };
        } },
      leave,
    ],
  },
  {
    id: 'bandit_ambush', image: 'event_10_bandit_ambush',
    options: [
      { key: 'event.bandit_ambush.fight', hint: 'event.bandit_ambush.fightHint',
        run: () => ({ text: 'event.bandit_ambush.fought', battle: { group: 'bandits', rewardMul: 2 } }) },
      { key: 'event.bandit_ambush.pay', hint: 'event.bandit_ambush.payHint', can: (r) => r.gold >= 40,
        run: (r) => { r.gold -= 40; return { text: 'event.bandit_ambush.paid' }; } },
    ],
  },
  {
    id: 'cave_treasure', image: 'event_05_cave_treasure',
    options: [
      { key: 'event.cave_treasure.enter', hint: 'event.cave_treasure.enterHint',
        run: () => ({ text: 'event.cave_treasure.entered', battle: { group: 'wilds', rewardMul: 2.5 } }) },
      leave,
    ],
  },
  {
    id: 'mercenary_camp', image: 'event_35_mercenary_camp',
    options: [
      { key: 'event.mercenary_camp.hire', hint: 'event.mercenary_camp.hireHint', can: (r) => r.gold >= 60,
        run: (r) => { r.gold -= 60; addLeadership(25, r); return { text: 'event.mercenary_camp.hired' }; } },
      { key: 'event.mercenary_camp.train', hint: 'event.mercenary_camp.trainHint', can: (r) => r.gold >= 40,
        run: (r) => { r.gold -= 40; r.atk += 1; return { text: 'event.mercenary_camp.trained' }; } },
      leave,
    ],
  },
  {
    id: 'forest_shrine', image: 'event_02_forest_shrine',
    options: [
      { key: 'event.forest_shrine.pray', hint: 'event.forest_shrine.prayHint',
        run: (r) => { r.def += 1; return { text: 'event.forest_shrine.prayed' }; } },
      { key: 'event.forest_shrine.take', hint: 'event.forest_shrine.takeHint',
        run: (r) => { r.gold += 70; r.leadership = Math.max(40, r.leadership - 10); for (const s of r.army) s.alloc = Math.min(s.alloc, r.leadership); return { text: 'event.forest_shrine.taken' }; } },
    ],
  },
  {
    id: 'knight_tournament', image: 'event_30_knight_tournament',
    options: [
      { key: 'event.knight_tournament.join', hint: 'event.knight_tournament.joinHint', can: (r) => r.gold >= 20,
        run: (r) => {
          r.gold -= 20;
          const g = rng(); const win = g.next() < 0.5 + 0.05 * r.atk; commitRng(g);
          if (win) { r.gold += 90; return { text: 'event.knight_tournament.won' }; }
          return { text: 'event.knight_tournament.lost' };
        } },
      leave,
    ],
  },
  {
    id: 'dormant_forge', image: 'event_57_dormant_forge',
    options: [
      { key: 'event.dormant_forge.work', hint: 'event.dormant_forge.workHint', can: (r) => r.army.some((s) => s.level < MAX_UNIT_LEVEL),
        run: (r) => {
          const g = rng(); const s = g.pick(r.army.filter((x) => x.level < MAX_UNIT_LEVEL));
          commitRng(g);
          return { text: 'event.dormant_forge.worked', vars: { unit: `unit.${s.unitId}` }, upgrade: s.unitId };
        } },
      leave,
    ],
  },

  // ---------- v0.23 (Ben 04.12.): more events, many with experience or gold ----------
  {
    id: 'campfire_stranger', image: 'event_01_campfire_stranger',
    options: [
      { key: 'event.campfire_stranger.listen', hint: 'event.xpHint', vars: (r) => ({ x: evXp(r, 25) }),
        run: (r) => ({ text: 'event.campfire_stranger.listened', ...giveXp(r, evXp(r, 25)) }) },
      { key: 'event.campfire_stranger.share', hint: 'event.campfire_stranger.shareHint', vars: (r) => ({ c: evCost(r, 15), x: evXp(r, 45) }),
        can: (r) => r.gold >= evCost(r, 15),
        run: (r) => { r.gold -= evCost(r, 15); return { text: 'event.campfire_stranger.shared', ...giveXp(r, evXp(r, 45)) }; } },
      leave,
    ],
  },
  {
    id: 'ruined_village', image: 'event_04_ruined_village',
    options: [
      { key: 'event.ruined_village.search', hint: 'event.ruined_village.searchHint', vars: (r) => ({ g: evGold(r, 35) }),
        run: (r) => { r.gold += evGold(r, 35); return { text: 'event.ruined_village.searched', vars: { g: evGold(r, 35) }, found: { loot: cityLoot(r, { wood: 3, stone: 2 }) } }; } },
      { key: 'event.ruined_village.help', hint: 'event.ruined_village.helpHint', vars: (r) => ({ x: evXp(r, 20) }),
        run: (r) => { addLeadership(10, r); return { text: 'event.ruined_village.helped', ...giveXp(r, evXp(r, 20)) }; } },
      leave,
    ],
  },
  {
    id: 'ancient_battlefield', image: 'event_12_ancient_battlefield',
    options: [
      { key: 'event.ancient_battlefield.bury', hint: 'event.xpHint', vars: (r) => ({ x: evXp(r, 35) }),
        run: (r) => ({ text: 'event.ancient_battlefield.buried', ...giveXp(r, evXp(r, 35)) }) },
      { key: 'event.ancient_battlefield.loot', hint: 'event.ancient_battlefield.lootHint',
        run: (r) => chance(0.4)
          ? { text: 'event.ancient_battlefield.risen', battle: { group: 'undead', rewardMul: 1.5 } }
          : { text: 'event.ancient_battlefield.looted', found: findItem(r, 'uncommon') } },
      leave,
    ],
  },
  {
    id: 'fortune_teller', image: 'event_16_fortune_teller',
    options: [
      { key: 'event.fortune_teller.cards', hint: 'event.fortune_teller.cardsHint', vars: (r) => ({ c: evCost(r, 30) }),
        can: (r) => r.gold >= evCost(r, 30),
        run: (r) => { r.gold -= evCost(r, 30); r.power = (r.power ?? 0) + 1; return { text: 'event.fortune_teller.read' }; } },
      { key: 'event.fortune_teller.orb', hint: 'event.fortune_teller.orbHint', vars: (r) => ({ c: evCost(r, 30) }),
        can: (r) => r.gold >= evCost(r, 30),
        run: (r) => { r.gold -= evCost(r, 30); r.knowledge = (r.knowledge ?? 0) + 1; return { text: 'event.fortune_teller.seen' }; } },
      leave,
    ],
  },
  {
    id: 'goblin_gambler', image: 'event_55_goblin_gambler',
    options: [
      { key: 'event.goblin_gambler.bet', hint: 'event.goblin_gambler.betHint',
        vars: (r) => ({ c: evCost(r, 30), w: 2 * evCost(r, 30), p: pct(Math.min(0.7, 0.45 + 0.05 * (r.knowledge ?? 0))) }),
        can: (r) => r.gold >= evCost(r, 30),
        run: (r): EventOutcome => {
          const c = evCost(r, 30);
          r.gold -= c;
          if (chance(Math.min(0.7, 0.45 + 0.05 * (r.knowledge ?? 0)))) { r.gold += 2 * c; return { text: 'event.goblin_gambler.won', vars: { w: 2 * c } }; }
          return { text: 'event.goblin_gambler.lost', vars: { c } };
        } },
      { key: 'event.goblin_gambler.rob', hint: 'event.goblin_gambler.robHint',
        run: () => ({ text: 'event.goblin_gambler.robbed', battle: { group: 'goblins', rewardMul: 1.5 } }) },
      leave,
    ],
  },
  {
    id: 'wizard_library', image: 'event_26_wizard_library',
    options: [
      { key: 'event.wizard_library.study', hint: 'event.xpHint', vars: (r) => ({ x: evXp(r, 40) }),
        run: (r) => ({ text: 'event.wizard_library.studied', ...giveXp(r, evXp(r, 40)) }) },
      { key: 'event.wizard_library.book', hint: 'event.wizard_library.bookHint',
        run: (r) => {
          const g = rng(); const s = spellReward(g, r); commitRng(g);
          if (!s) return { text: 'event.wizard_library.nothing', ...giveXp(r, evXp(r, 40)) };
          learnSpell(s.id, r);
          return { text: 'event.wizard_library.took', found: { spell: s } };
        } },
      leave,
    ],
  },
  {
    id: 'meteor_crater', image: 'event_27_meteor_crater',
    options: [
      { key: 'event.meteor_crater.mine', hint: 'event.meteor_crater.mineHint', vars: (r) => ({ g: evGold(r, 20) }),
        run: (r) => { r.gold += evGold(r, 20); return { text: 'event.meteor_crater.mined', vars: { g: evGold(r, 20) }, found: { loot: cityLoot(r, { ore: 3, crystals: 2 }) } }; } },
      { key: 'event.meteor_crater.touch', hint: 'event.meteor_crater.touchHint',
        run: (r) => { r.power = (r.power ?? 0) + 1; r.def = Math.max(0, r.def - 1); return { text: 'event.meteor_crater.touched' }; } },
      leave,
    ],
  },
  {
    id: 'treasure_cove', image: 'event_33_treasure_cove',
    options: [
      { key: 'event.treasure_cove.take', hint: 'event.goldHint', vars: (r) => ({ g: evGold(r, 45) }),
        run: (r) => { r.gold += evGold(r, 45); return { text: 'event.treasure_cove.taken', vars: { g: evGold(r, 45) } }; } },
      { key: 'event.treasure_cove.wreck', hint: 'event.treasure_cove.wreckHint',
        run: () => ({ text: 'event.treasure_cove.pirates', battle: { group: 'bandits', rewardMul: 2.5 } }) },
    ],
  },
  {
    id: 'alchemist_wagon', image: 'event_38_alchemist_wagon',
    options: [
      { key: 'event.alchemist_wagon.drink', hint: 'event.alchemist_wagon.drinkHint', vars: (r) => ({ g: evGold(r, 30) }),
        run: (r) => {
          r.gold += evGold(r, 30);
          if (chance(0.5)) { r.atk += 2; return { text: 'event.alchemist_wagon.strong', vars: { g: evGold(r, 30) } }; }
          r.def = Math.max(0, r.def - 1);
          return { text: 'event.alchemist_wagon.sick', vars: { g: evGold(r, 30) } };
        } },
      { key: 'event.alchemist_wagon.buy', hint: 'event.alchemist_wagon.buyHint', vars: (r) => ({ c: evCost(r, 30) }),
        can: (r) => r.gold >= evCost(r, 30),
        run: (r) => { r.gold -= evCost(r, 30); return { text: 'event.alchemist_wagon.bought', found: { cons: findCons(r, 2) } }; } },
      leave,
    ],
  },
  {
    id: 'harvest_festival', image: 'event_39_harvest_festival',
    options: [
      { key: 'event.harvest_festival.celebrate', hint: 'event.harvest_festival.celebrateHint',
        run: (r) => { addLeadership(10, r); return { text: 'event.harvest_festival.celebrated' }; } },
      { key: 'event.harvest_festival.contest', hint: 'event.harvest_festival.contestHint',
        vars: (r) => ({ p: pct(atkChance(r, 0.45)), g: evGold(r, 40), x: evXp(r, 20) }),
        run: (r) => {
          if (chance(atkChance(r, 0.45))) { r.gold += evGold(r, 40); return { text: 'event.harvest_festival.won', vars: { g: evGold(r, 40) }, ...giveXp(r, evXp(r, 20)) }; }
          return { text: 'event.harvest_festival.lost', ...giveXp(r, evXp(r, 10)) };
        } },
    ],
  },
  {
    id: 'royal_envoy', image: 'event_43_royal_envoy',
    options: [
      { key: 'event.royal_envoy.troops', hint: 'event.royal_envoy.troopsHint', vars: (r) => ({ g: evGold(r, 70) }),
        can: (r) => r.leadership > 60,
        run: (r) => { r.gold += evGold(r, 70); r.leadership -= 10; return { text: 'event.royal_envoy.paid', vars: { g: evGold(r, 70) } }; } },
      { key: 'event.royal_envoy.escort', hint: 'event.xpHint', vars: (r) => ({ x: evXp(r, 40) }),
        run: (r) => ({ text: 'event.royal_envoy.escorted', ...giveXp(r, evXp(r, 40)) }) },
      leave,
    ],
  },
  {
    id: 'mountain_hermit', image: 'event_31_mountain_hermit',
    options: [
      { key: 'event.mountain_hermit.meditate', hint: 'event.xpHint', vars: (r) => ({ x: evXp(r, 40) }),
        run: (r) => ({ text: 'event.mountain_hermit.meditated', ...giveXp(r, evXp(r, 40)) }) },
      { key: 'event.mountain_hermit.sword', hint: 'event.mountain_hermit.swordHint',
        run: (r) => { r.atk += 1; return { text: 'event.mountain_hermit.trained' }; } },
      { key: 'event.mountain_hermit.shield', hint: 'event.mountain_hermit.shieldHint',
        run: (r) => { r.def += 1; return { text: 'event.mountain_hermit.trained' }; } },
    ],
  },
  {
    id: 'sealed_vault', image: 'event_36_sealed_vault',
    options: [
      { key: 'event.sealed_vault.break', hint: 'event.sealed_vault.breakHint',
        run: (r) => {
          r.atk = Math.max(0, r.atk - 1); r.def = Math.max(0, r.def - 1);
          const a = findArtifact(r);
          if (!a) { r.gold += evGold(r, 60); return { text: 'event.sealed_vault.empty', vars: { g: evGold(r, 60) } }; }
          return { text: 'event.sealed_vault.opened', found: { artifact: a } };
        } },
      leave,
    ],
  },
  {
    id: 'sleeping_dragon', image: 'event_42_sleeping_dragon',
    options: [
      { key: 'event.sleeping_dragon.steal', hint: 'event.sleeping_dragon.stealHint', vars: (r) => ({ g: evGold(r, 70) }),
        run: (r) => {
          if (chance(0.65)) { r.gold += evGold(r, 70); return { text: 'event.sleeping_dragon.stolen', vars: { g: evGold(r, 70) } }; }
          return { text: 'event.sleeping_dragon.woke', battle: { group: 'wilds', rewardMul: 2 } };
        } },
      leave,
    ],
  },
  {
    id: 'ghostly_monastery', image: 'event_44_ghostly_monastery',
    options: [
      { key: 'event.ghostly_monastery.pray', hint: 'event.xpHint', vars: (r) => ({ x: evXp(r, 35) }),
        run: (r) => ({ text: 'event.ghostly_monastery.prayed', ...giveXp(r, evXp(r, 35)) }) },
      { key: 'event.ghostly_monastery.crypt', hint: 'event.ghostly_monastery.cryptHint',
        run: () => ({ text: 'event.ghostly_monastery.opened', battle: { group: 'undead', rewardMul: 2 } }) },
      leave,
    ],
  },
  {
    id: 'dragon_bones', image: 'event_14_dragon_bones',
    options: [
      { key: 'event.dragon_bones.study', hint: 'event.xpHint', vars: (r) => ({ x: evXp(r, 30) }),
        run: (r) => ({ text: 'event.dragon_bones.studied', ...giveXp(r, evXp(r, 30)) }) },
      { key: 'event.dragon_bones.teeth', hint: 'event.goldHint', vars: (r) => ({ g: evGold(r, 40) }),
        run: (r) => { r.gold += evGold(r, 40); return { text: 'event.dragon_bones.sold', vars: { g: evGold(r, 40) } }; } },
    ],
  },
  {
    id: 'crystal_mine', image: 'event_80_crystal_mine',
    options: [
      { key: 'event.crystal_mine.dig', hint: 'event.crystal_mine.digHint', vars: (r) => ({ g: evGold(r, 15) }),
        run: (r) => { r.gold += evGold(r, 15); return { text: 'event.crystal_mine.dug', vars: { g: evGold(r, 15) }, found: { loot: cityLoot(r, { crystals: 3, ore: 2 }) } }; } },
      { key: 'event.crystal_mine.focus', hint: 'event.crystal_mine.focusHint',
        run: (r) => { r.knowledge = (r.knowledge ?? 0) + 1; return { text: 'event.crystal_mine.focused' }; } },
      leave,
    ],
  },
  {
    id: 'tavern_brawl', image: 'event_89_tavern_brawl',
    options: [
      { key: 'event.tavern_brawl.brawl', hint: 'event.tavern_brawl.brawlHint', vars: (r) => ({ x: evXp(r, 20), g: evGold(r, 15) }),
        run: (r) => { r.gold += evGold(r, 15); return { text: 'event.tavern_brawl.brawled', vars: { g: evGold(r, 15) }, ...giveXp(r, evXp(r, 20)) }; } },
      { key: 'event.tavern_brawl.round', hint: 'event.tavern_brawl.roundHint', vars: (r) => ({ c: evCost(r, 25) }),
        can: (r) => r.gold >= evCost(r, 25),
        run: (r) => { r.gold -= evCost(r, 25); addLeadership(15, r); return { text: 'event.tavern_brawl.recruited' }; } },
      leave,
    ],
  },
  {
    id: 'rival_champion', image: 'event_78_rival_champion',
    options: [
      { key: 'event.rival_champion.duel', hint: 'event.rival_champion.duelHint',
        vars: (r) => ({ p: pct(atkChance(r, 0.35)), g: evGold(r, 60), x: evXp(r, 30), c: evCost(r, 30) }),
        run: (r): EventOutcome => {
          if (chance(atkChance(r, 0.35))) { r.gold += evGold(r, 60); return { text: 'event.rival_champion.won', vars: { g: evGold(r, 60) }, ...giveXp(r, evXp(r, 30)) }; }
          const c = Math.min(r.gold, evCost(r, 30));
          r.gold -= c;
          return { text: 'event.rival_champion.lost', vars: { c }, ...giveXp(r, evXp(r, 15)) };
        } },
      { key: 'event.rival_champion.decline', run: () => ({ text: 'event.rival_champion.declined' }) },
    ],
  },
  {
    id: 'lady_of_the_lake', image: 'event_50_lady_of_the_lake',
    options: [
      { key: 'event.lady_of_the_lake.blade', hint: 'event.lady_of_the_lake.bladeHint',
        run: (r) => ({ text: 'event.lady_of_the_lake.given', found: findItem(r, 'rare', 'weapon') }) },
      { key: 'event.lady_of_the_lake.bless', hint: 'event.xpHint', vars: (r) => ({ x: evXp(r, 35) }),
        run: (r) => ({ text: 'event.lady_of_the_lake.blessed', ...giveXp(r, evXp(r, 35)) }) },
    ],
  },
];

export const EVENT_IDS = EVENTS.map((e) => e.id);
export const eventById = (id: string): GameEvent => EVENTS.find((e) => e.id === id)!;
void run;
