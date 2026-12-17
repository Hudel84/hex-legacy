// Special artifacts (v0.27): checks each rule in random battles and shows how much it helps.
// Usage: npx tsx sim/artifact_test.ts [battles per artifact]
import { Battle } from '../src/battle/engine';
import { UNITS } from '../src/data/units';
import { combine, type ModPatch } from '../src/battle/mods';
import { Rng } from '../src/run/rng';
import { SPELLS } from '../src/battle/spells';

const N = Number(process.argv[2] ?? 200);
const ids = Object.keys(UNITS).filter((id) => !id.startsWith('summon_') && !id.includes('treasure') && !id.startsWith('boss_') && !id.startsWith('elite_'));
const shooters = ids.filter((id) => UNITS[id].ranged);
const SP = Object.keys(SPELLS);
const CASES: [string, ModPatch][] = [
  ['none', {}], ['fogRanged', { fogRanged: 1 }], ['ambush', { ambush: 1 }], ['stopClock', { stopClock: 4 }], ['petrify', { petrify: 1 }],
  ['phoenix', { phoenix: 0.4 }], ['catapult', { catapult: 0.05 }], ['firstCrit', { firstCrit: 1 }], ['cleanse', { cleanse: 1 }],
  ['silence', { silence: 2 }], ['steadyAim', { steadyAim: 1 }],
];
let errors = 0;
const fail = (msg: string) => { if (errors++ < 10) console.log('ERROR', msg); };
for (const [name, mods] of CASES) {
  let wins = 0; let fired = 0;
  for (let i = 0; i < N; i++) {
    const g = new Rng(4000 + i);
    const army = (side: string) => Array.from({ length: g.int(2, 4) }, (_, j) => {
      const id = j === 0 && side === 'enemy' ? g.pick(shooters) : j === 0 ? g.pick(shooters) : g.pick(ids);
      return { def: UNITS[id], count: Math.max(1, Math.round(g.int(120, 260) / UNITS[id].cost)) };
    });
    const hero = () => ({ atk: 1, def: 1, power: 2, knowledge: 3, spells: [{ id: g.pick(SP), level: 2 }, { id: g.pick(SP), level: 2 }] });
    const b = new Battle({ seed: 7000 + i, obstacles: Battle.randomObstacles(7000 + i, 3),
      player: { hero: hero(), army: army('player'), mods: combine(mods) }, enemy: { hero: hero(), army: army('enemy') } });
    let round = 0; let k = 0;
    const firstAttack = new Set<number>();
    const check = (ev: ReturnType<Battle['act']>) => {
      for (const e of ev) {
        if (e.type === 'round') round = e.round;
        if (e.type === 'skill' && e.side === 'player' && e.name === `skill.${name === 'fogRanged' ? 'fog' : name}`) fired++;
        if (e.type === 'attack') {
          const att = b.stack(e.uid)!;
          if (name === 'fogRanged' && round === 1 && att.side === 'enemy' && e.ranged && att.def.ranged) fail(`${name}: enemy shot in round 1`);
          if (name === 'ambush' && round === 1 && att.side === 'enemy' && e.counter) fail(`${name}: enemy retaliated in round 1`);
          if (name === 'firstCrit' && att.side === 'player' && !e.counter && !firstAttack.has(e.uid)) {
            firstAttack.add(e.uid);
            if (!e.crit) fail(`${name}: first attack was not critical (${att.def.id}, ranged ${e.ranged}, ${JSON.stringify(ev.map((x) => x.type))})`);
          }
          if (name === 'steadyAim' && att.side === 'player' && e.ranged && b.adjacentEnemies(att).length) fired++;
        }
        if (e.type === 'ability' && name === 'silence' && b.stack(e.uid)?.side === 'enemy' && round <= 2) fail(`${name}: enemy ability in round ${round}`);
        if (e.type === 'useItem') firstAttack.size;   // scrolls are not spells of the hero
      }
    };
    while (!b.winner && k++ < 800) {
      check(b.nextTurn()); if (b.winner) break;
      check(b.act(b.decide()));
    }
    if (b.winner === 'player') wins++;
  }
  console.log(`${name.padEnd(10)} player wins ${(100 * wins / N).toFixed(0).padStart(3)}%  effect fired ${fired}`);
}
// reflected damage: based on the hit before the target's damage reduction
{
  const att = UNITS[ids.find((id) => !UNITS[id].ranged && UNITS[id].dmg[0] === UNITS[id].dmg[1])! ?? ids[0]];
  let reflectOk = 0;
  for (let i = 0; i < 40; i++) {
    const def = UNITS[ids[i % ids.length]];
    const b = new Battle({ seed: 1 + i, obstacles: [],
      player: { hero: { atk: 0, def: 0 }, army: [{ def: att, count: 10 }], mods: combine({}) },
      enemy: { hero: { atk: 0, def: 30 }, army: [{ def, count: 50 }], mods: combine({ thorns: 0.5, taken: 0.5 }) } });
    let k = 0;
    while (!b.winner && k++ < 300) {
      const turn = b.nextTurn(); if (b.winner) break;
      const ev = [...turn, ...b.act(b.decide())];
      for (let j = 0; j < ev.length; j++) {
        const e = ev[j];
        if (e.type === 'attack' && !e.counter && b.stack(e.uid)?.side === 'player' && !e.ranged) {
          const back = ev.slice(j + 1).find((x) => x.type === 'dot' && x.source === 'thorns');
          if (back && back.type === 'dot') {
            // the target halves the damage (taken 50 %) and has far more DEF: the reflection must exceed half of what landed
            if (back.damage + 1 < e.damage * 0.5 * 2 && e.kills < 50) fail(`thorns: ${back.damage} back for ${e.damage} dealt`);
            else reflectOk++;
          }
        }
      }
    }
  }
  console.log(`thorns checks ${reflectOk}`);
}
console.log(errors ? `${errors} errors` : 'all rules hold');
if (errors) process.exit(1);
