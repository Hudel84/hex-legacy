// How much of an enemy army does ONE hero spell remove? (Ben 29.11.: "act 3: every fight won with the first spell")
// Usage: npx tsx sim/magic_dbg.ts [act=3] [power=8,12]   – env ECHO=1 compares the v0.21.1 echo instead of mass
import { Battle } from '../src/battle/engine';
import { newRun, setRun, run, advanceAct } from '../src/run/state';
import { buildEnemy, battleConfig } from '../src/run/encounters';
import { SPELLS } from '../src/battle/spells';

const ACT = Number(process.argv[2] ?? 3);
const POWERS = (process.argv[3] ?? '8,12').split(',').map(Number);
const DMG = ['smite', 'radiantBurst', 'lightningBolt', 'chainLightning', 'thunderstorm', 'lifeDrain', 'deathCloud', 'soulHarvest', 'rockSpike', 'boulderThrow', 'earthquake', 'fireball', 'meteor', 'inferno', 'poisonSpores'];
const cfgs = [];
for (let seed = 1; seed <= 12; seed++) {
  setRun(newRun('human_hero_knight_commander', 500 + seed, 0));
  for (let a = 1; a < ACT; a++) advanceAct();
  for (const n of run().map.filter((x) => x.type === 'battle' || x.type === 'elite')) cfgs.push({ type: n.type, cfg: battleConfig(n, buildEnemy(n)) });
}
const worth = (b: Battle) => b.stacks.filter((s) => s.side === 'enemy').reduce((a, s) => a + s.count * s.def.cost, 0);
console.log(`act ${ACT}: ${cfgs.length} fights, enemy army worth avg ${Math.round(cfgs.reduce((a, c) => a + c.cfg.setup.enemy.army.reduce((x, y) => x + y.count * y.def.cost, 0), 0) / cfgs.length)}`);
for (const p of POWERS) {
  console.log(`\nspell power ${p}, level 3, +70 % school damage (talent 1a + 2b) – % of enemy army worth removed by one cast (normal / elite)`);
  for (const mass of [false, true]) {
    const row: string[] = [];
    for (const id of DMG) {
      const sp = SPELLS[id];
      const res: Record<string, number[]> = { battle: [], elite: [] };
      for (const { type, cfg } of cfgs) {
        const mk = () => {
          const setup = structuredClone({ ...cfg.setup, player: { ...cfg.setup.player, hero: { ...cfg.setup.player.hero, power: p, knowledge: 20, spells: [{ id, level: 3 }] } } });
          const b = new Battle(setup);
          (b.mods.player as Record<string, number>)[`${sp.school}Dmg`] = 0.7;
          if (mass) (b.mods.player as Record<string, number>)[`${sp.school}${sp.target === 'ally' ? 'MassAlly' : 'MassEnemy'}`] = 1;
          while (!b.active || b.active.side !== 'player') b.nextTurn();
          return b;
        };
        const b0 = mk();
        const before = worth(b0);
        let best = 0;
        for (const tgt of b0.spellTargets('player', id)) {
          const b = mk();
          if (!b.isLegalCast('player', id, tgt)) continue;
          b.cast('player', id, tgt);
          best = Math.max(best, 1 - worth(b) / before);
        }
        res[type].push(best);
      }
      const avg = (a: number[]) => a.length ? Math.round(100 * a.reduce((x, y) => x + y, 0) / a.length) : 0;
      row.push(`${id} ${avg(res.battle)}/${avg(res.elite)}`);
    }
    console.log(`${mass ? (process.env.ECHO ? 'ECHO' : 'MASS') : 'single'}: ${row.join(', ')}`);
  }
}
