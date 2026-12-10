// Bosses are immune to control effects (v0.26, Ben 07.12.): stun, fear, roots, confusion; traps do not stop them.
// Player armies with control abilities, control spells and traps fight every boss; no boss may ever carry one of
// these statuses, control spells must not target it and a boss that steps on a trap still reaches the end of its path.
// Usage: npx tsx sim/boss_immune_test.ts [battles per boss]
import { Battle, BOSS_IMMUNE, isBoss } from '../src/battle/engine';
import { UNITS } from '../src/data/units';
import { combine } from '../src/battle/mods';
import { Rng } from '../src/run/rng';

const N = Number(process.argv[2] ?? 20);
const bosses = Object.keys(UNITS).filter((id) => id.startsWith('boss_'));
const CONTROL = ['entangle', 'seduce', 'smash', 'rootStrike', 'dive'];
const controllers = Object.keys(UNITS).filter((id) => CONTROL.includes(UNITS[id].active ?? ''));
const others = Object.keys(UNITS).filter((id) => !id.startsWith('summon_') && !id.startsWith('boss_') && !id.startsWith('elite_') && !id.includes('treasure'));
let bad = 0, battles = 0, trapsOnBoss = 0, resisted = 0, casts = 0;
for (const bid of bosses) {
  for (let i = 0; i < N; i++) {
    const g = new Rng(31 + i * 7 + bid.length);
    const army = [UNITS[g.pick(controllers)], UNITS[g.pick(controllers)], UNITS[g.pick(others)]].map((def) => ({ def, count: Math.max(2, Math.round(260 / def.cost)) }));
    const spells = ['fear', 'confusion', 'entanglingRoots', 'slow'].map((id) => ({ id, level: 3 }));
    const b = new Battle({ seed: 77 + i, obstacles: Battle.randomObstacles(77 + i, 2),
      player: { hero: { atk: 4, def: 4, power: 4, knowledge: 10, spells }, army, mods: combine({ traps: 3, trapStun: 1 }) },
      enemy: { hero: { atk: 2, def: 2 }, army: [{ def: UNITS[bid], count: 1 }] } });
    battles++;
    const boss = b.stacks.find((s) => s.side === 'enemy' && isBoss(s.def))!;
    let k = 0;
    while (!b.winner && k++ < 500) {
      b.nextTurn(); if (b.winner) break;
      // control spells never offer the boss as a target
      for (const sp of ['fear', 'confusion', 'entanglingRoots']) if (b.spellTargets('player', sp).includes(boss.uid)) { bad++; console.log('spell target', sp, bid); }
      const side = b.active!.side;
      for (const e of b.aiCast(side)) if (e.type === 'cast') casts++;
      if (b.winner) break;
      const ev = b.act(b.decide());
      let moveEnd: string | null = null;
      for (const e of ev) {
        if (e.type === 'move' && e.uid === boss.uid) moveEnd = `${e.path[e.path.length - 1].col},${e.path[e.path.length - 1].row}`;
        if (e.type === 'trap' && !e.on && e.uid === boss.uid) trapsOnBoss++;
        if (e.type === 'resist' && e.uid === boss.uid) resisted++;
      }
      if (moveEnd && boss.count > 0 && `${boss.pos.col},${boss.pos.row}` !== moveEnd) { bad++; console.log('boss stopped', bid); }
      const st = boss.statuses.find((x) => BOSS_IMMUNE.has(x.id));
      if (st && boss.count > 0) { bad++; console.log('status on boss', st.id, bid); }
    }
  }
}
console.log(`bosses ${bosses.length}, battles ${battles}: traps sprung by bosses ${trapsOnBoss}, resisted ${resisted}, casts ${casts}, errors ${bad}`);
if (bad) process.exit(1);
