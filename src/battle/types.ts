import type { Hex } from './hex';

export type Faction = 'human' | 'elf' | 'dwarf' | 'undead' | 'orc' | 'demon' | 'neutral';
export type Side = 'player' | 'enemy';

/** Static data of a unit type (from data/units.json). */
export interface UnitDef {
  id: string;
  faction: Faction;
  tier: number;
  hp: number;
  atk: number;
  def: number;
  dmg: [number, number];
  ini: number;
  speed: number;
  cost: number;
  ranged?: number;          // number of shots, absent = melee
  sizeScale?: number;       // sprite size override (elites, bosses)
  active?: string;          // active ability id (see abilities in engine)
  mounted?: boolean;        // riders and beasts of burden (spearmen resist them)
  wide?: boolean;           // occupies two hexes (bosses)
  faceLeft?: boolean;       // the artwork looks to the left (flipped so it faces like all others)
  feetY?: number;           // where the feet are (fraction of the frame height) when the lowest pixel is not the feet (tail, v0.22.2)
  level?: number;           // upgrade level of the player's unit type (0-5)
  ups?: string[];           // chosen upgrades (shown in the unit info)
  role?: string;            // upgrade pool: tank, fighter, ranged, mage, support
  mods?: Partial<import('./mods').SideMods>;   // per-unit battle modifiers (upgrades, synergies)
  flying?: boolean;
  undead?: boolean;
  /** passive keys handled by the engine */
  passives?: string[];
  sheet: string;            // idle sprite sheet path (relative to assets/)
  still?: string;           // use this still image instead (idle video cut the figure off)
  elemental?: boolean;      // Summoning talent creature (v0.26): stats come from its people's unit of the summoned tier
  tint?: string;            // colour tint of the sprite (#rrggbb), e.g. elementals that borrow a neutral's artwork
  portrait: string;
}

export interface HeroStats {
  atk: number;
  def: number;
  power?: number;          // spell power (Zauberkraft)
  knowledge?: number;      // 10 mana per point (Wissen)
  spells?: { id: string; level: number }[];
  consumables?: string[];  // belt: consumable ids ('' = empty place)
  summon?: { id: string; count: number; tier?: number };  // Summoning talent: creatures that join at battle start (elementals: tier)
}

/** One stack on the battlefield. */
export interface Stack {
  uid: number;
  def: UnitDef;
  side: Side;
  count: number;
  startCount: number;
  topHp: number;            // remaining hp of the top creature
  pos: Hex;
  shots: number;
  retaliated: boolean;      // already countered this round
  defending: boolean;
  waited: boolean;
  acted: boolean;
  started: boolean;         // start-of-turn effects (cooldown, statuses, regeneration ...) done this round
  bonusTurn: boolean;       // morale: already had its extra action this round
  cooldown: number;         // rounds until the active ability is ready again (0 = ready)
  attacks: number;          // own attacks this battle (first-strike talents)
  counters: number;         // counter-attacks used this round
  statuses: Status[];
  summonRounds?: number;    // summoned stacks vanish when this reaches 0
}

export type StatusId = 'poison' | 'atkDown' | 'defDown' | 'shield' | 'spearwall' | 'disembodied'
  // from hero spells and people passives
  | 'bless' | 'ward' | 'haste' | 'slow' | 'focus' | 'confused' | 'fear' | 'root' | 'regrowth' | 'thornskin'
  | 'burn' | 'frenzy' | 'fury' | 'marked' | 'stun'
  // taunt (v0.26): value = uid of the taunting stack, which the taunted stack must attack if it can
  | 'taunt';
export interface Status { id: StatusId; turns: number; value: number; }

export type BattleEvent =
  | { type: 'move'; uid: number; path: Hex[] }
  | { type: 'attack'; uid: number; target: number; ranged: boolean; counter: boolean;
      damage: number; kills: number; left: number; crit?: boolean }
  | { type: 'heal'; uid: number; amount: number; count: number }
  | { type: 'ability'; uid: number; ability: string; target?: number; at?: Hex }
  | { type: 'status'; uid: number; status: StatusId; on: boolean }
  | { type: 'dot'; uid: number; damage: number; kills: number; left: number; source?: 'thorns' | 'burn' | 'trap' | 'skill' | 'decay' | 'hellfire' }
  | { type: 'cast'; side: Side; spell: string; target?: number; at?: Hex; mana: number; echo?: boolean }
  | { type: 'spellHit'; uid: number; spell: string; damage: number; kills: number; left: number; absorbed?: number }
  | { type: 'resist'; uid: number; status: StatusId }
  | { type: 'useItem'; side: Side; item: string; index: number; target?: number }
  | { type: 'summon'; uid: number }
  | { type: 'vanish'; uid: number }
  | { type: 'flee'; uid: number }
  /** A boss skill or relic effect at the start of a round (name = i18n key). */
  | { type: 'skill'; side: Side; uid?: number; name: string }
  /** A trap was laid (on) or sprung by stack `uid` (off). */
  | { type: 'trap'; hex: Hex; side: Side; on: boolean; uid?: number }
  | { type: 'teleport'; uid: number; to: Hex }
  | { type: 'skip'; uid: number; reason: 'fear' }
  | { type: 'ward'; uid: number; absorbed: number }
  | { type: 'death'; uid: number }
  | { type: 'wait'; uid: number }
  /** Morale: the stack acts once more right away (once per round). */
  | { type: 'morale'; uid: number }
  | { type: 'defend'; uid: number }
  | { type: 'round'; round: number }
  | { type: 'turn'; uid: number }
  | { type: 'end'; winner: Side };
