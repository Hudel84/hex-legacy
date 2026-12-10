import raw from './units.json';
import type { UnitDef } from '../battle/types';

export const UNITS: Record<string, UnitDef> = Object.fromEntries(
  Object.entries(raw as unknown as Record<string, Omit<UnitDef, 'id'>>).map(([id, d]) => [id, { id, ...d } as UnitDef]),
);

/** Summoning talent (v0.26, Ben 07.12.: unique troops per people instead of the people's own units): every people
 *  summons its own elemental. Its stats are those of the people's unit of the summoned tier, its passives, flying and
 *  look are its own (no shots). */
export const ELEMENTAL_OF: Record<string, string> = {
  human: 'summon_light_elemental', elf: 'summon_nature_elemental', dwarf: 'summon_earth_elemental',
  undead: 'summon_shadow_elemental', orc: 'summon_storm_elemental', demon: 'summon_fire_elemental',
};
export function summonDef(id: string, tier?: number): UnitDef | undefined {
  const e = UNITS[id];
  if (!e?.elemental) return e;
  const t = Math.max(1, Math.min(6, tier ?? 1));
  const base = Object.values(UNITS).find((u) => u.faction === e.faction && u.tier === t && !u.elemental && !u.id.startsWith('summon_'));
  if (!base) return e;
  return { ...e, tier: t, hp: base.hp, atk: base.atk, def: base.def, dmg: [...base.dmg] as [number, number], ini: base.ini, speed: base.speed, cost: base.cost };
}
