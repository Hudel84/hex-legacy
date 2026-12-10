// How well does each tank protect a fragile shooter? (v0.26 tank rework, Ben 07.12.)
// Player: tank + crossbowmen (same leadership each) vs random enemy armies of the same total leadership, AI on both sides.
// Prints win rate, how much of the shooter stack was lost on average and how often the tank used its ability.
// Usage: npx tsx sim/tank_test.ts [battles per tank]
import { Battle } from '../src/battle/engine';
import { UNITS } from '../src/data/units';
import { Rng } from '../src/run/rng';

const N = Number(process.argv[2] ?? 300);
const LEAD = 240;
const TANKS = (process.env.TANKS ?? 'human_t1_spearman,undead_t2_zombie,undead_t3_ghost,dwarf_t4_shieldwall_guard,dwarf_t5_steam_golem,elf_t3_forest_warden,elf_t6_ancient_treant,orc_t5_ogre,dwarf_t2_hammerer,human_t6_paladin').split(',');
const shooter = UNITS.human_t2_crossbowman;
const foes = Object.keys(UNITS).filter((id) => !id.startsWith('summon_') && !id.startsWith('boss_') && !id.startsWith('elite_') && !id.includes('treasure') && UNITS[id].tier <= 4);
for (const tid of TANKS) {
  const tank = UNITS[tid];
  let won = 0, lost = 0, uses = 0, tankLost = 0;
  for (let i = 0; i < N; i++) {
    const g = new Rng(4242 + i);
    const n = g.int(2, 3);
    const enemy = Array.from({ length: n }, () => UNITS[g.pick(foes)]).map((def) => ({ def, count: Math.max(1, Math.round(LEAD * 2 / n / def.cost)) }));
    const b = new Battle({ seed: 99 + i, obstacles: Battle.randomObstacles(99 + i, 3),
      player: { hero: { atk: 2, def: 2 }, army: [{ def: tank, count: Math.max(1, Math.round(LEAD / tank.cost)) }, { def: shooter, count: Math.round(LEAD / shooter.cost) }] },
      enemy: { hero: { atk: 2, def: 2 }, army: enemy } });
    const sh = b.stacks.find((s) => s.side === 'player' && s.def.id === shooter.id)!;
    const tk = b.stacks.find((s) => s.side === 'player' && s.def.id === tid)!;
    let k = 0;
    while (!b.winner && k++ < 500) {
      b.nextTurn(); if (b.winner) break;
      const a = b.decide();
      if (a.type === 'ability' && b.active === tk) uses++;
      b.act(a);
    }
    if (b.winner === 'player') won++;
    lost += 1 - sh.count / sh.startCount;
    tankLost += 1 - tk.count / tk.startCount;
  }
  console.log(`${tid.padEnd(28)} won ${(100 * won / N).toFixed(0).padStart(3)}%  shooter lost ${(100 * lost / N).toFixed(0).padStart(3)}%  tank lost ${(100 * tankLost / N).toFixed(0).padStart(3)}%  ability ${(uses / N).toFixed(2)}/battle`);
}
