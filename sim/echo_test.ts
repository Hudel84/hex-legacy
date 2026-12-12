// v0.21.1 echo talent: every spell with the school's MassAlly/MassEnemy mod, both sides, battles played to the end.
// Usage: npx tsx sim/echo_test.ts
import { Battle } from '../src/battle/engine';
import { newRun, setRun, run, advanceAct } from '../src/run/state';
import { buildEnemy, battleConfig } from '../src/run/encounters';
import { SPELLS, SCHOOLS, noTarget } from '../src/battle/spells';

// knowledge 1 (10 mana) in some battles: the echo must also work when the cast used up the last mana
let casts = 0, echoes = 0, sameTarget = 0, errors = 0, done = 0, areaEchoes = 0, areaSplash = 0, massEchoes = 0;
const ids = Object.keys(SPELLS);
for (let seed = 1; seed <= 6; seed++) {
  setRun(newRun('elf_hero_druid', 900 + seed, 0));
  if (seed > 3) advanceAct();
  for (const n of run().map.filter((x) => x.type === 'battle').slice(0, 6)) {
    const cfg = battleConfig(n, buildEnemy(n));
    for (let k = 0; k < ids.length; k += 4) {
      const spells = ids.slice(k, k + 4).map((id) => ({ id, level: 3 }));
      const setup = structuredClone({ ...cfg.setup,
        player: { ...cfg.setup.player, hero: { ...cfg.setup.player.hero, power: 6, knowledge: k % 8 ? 30 : 1, spells } },
        enemy: { ...cfg.setup.enemy, hero: { ...cfg.setup.enemy.hero, power: 4, knowledge: 30, spells } } });
      const b = new Battle(setup);
      for (const side of ['player', 'enemy'] as const) for (const sc of SCHOOLS) {
        (b.mods[side] as Record<string, number>)[`${sc}MassAlly`] = 1;
        (b.mods[side] as Record<string, number>)[`${sc}MassEnemy`] = 1;
      }
      try {
        let g = 0;
        while (!b.winner && g++ < 400) {
          b.nextTurn(); if (b.winner) break;
          const ev = b.aiCast(b.active!.side);
          const cs = ev.filter((e) => e.type === 'cast') as { target?: number; echo?: boolean }[];
          casts += cs.filter((c) => !c.echo).length;
          const ec = cs.find((c) => c.echo);
          if (ec && SPELLS[(ev[0] as { spell: string }).spell]?.target === 'area') {
            // v0.26: an area echo splashes too (more than one stack hit after the echo cast when enemies stand together)
            areaEchoes++;
            const after = ev.slice(ev.indexOf(ec as never) + 1).filter((e) => e.type === 'spellHit' || e.type === 'status');
            if (new Set(after.map((e) => (e as { uid: number }).uid)).size > 1) areaSplash++;
          }
          if (ec && noTarget(SPELLS[(ev[0] as { spell: string }).spell]?.target ?? '')) massEchoes++;   // v0.26.2: mass spells echo without target
          else if (ec) { echoes++; if (ec.target === cs[0].target) sameTarget++; if (ec.target === undefined) throw new Error('echo without target'); }
          if (b.winner) break;
          b.act(b.decide());
        }
        done++;
      } catch (e) { errors++; console.log('ERROR', (e as Error).message, spells.map((s) => s.id).join(',')); }
    }
  }
}
console.log(`battles ${done}, errors ${errors}, casts ${casts}, echoes ${echoes} (same target as the first: ${sameTarget}), area echoes ${areaEchoes} (with splash: ${areaSplash}), mass echoes ${massEchoes}`);
