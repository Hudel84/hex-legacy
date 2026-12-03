// Trap damage by target kind and hero stats. Usage: HERO=dwarf_hero_sapper_master FULL=1 npx tsx sim/trap_dbg.ts 1 200
// (patches Battle before meta_sim runs; prints a table at exit)
import { Battle } from '../src/battle/engine';
type Row = { kind: string; dmg: number; hp: number; atk: number; pow: number };
const rows: Row[] = [];
const B = Battle.prototype as any;
const orig = B.hurt;
B.hurt = function (s: any, dmg: number, ev: any, source: string) {
  if (source === 'trap' && s.side === 'enemy') {
    const id: string = s.def.id;
    const kind = id.startsWith('boss_') || id.startsWith('void') ? 'boss' : id.startsWith('elite_') ? 'elite' : 'normal';
    const h = this.heroes.player;
    rows.push({ kind, dmg, hp: this.hpTotal(s), atk: h.atk, pow: h.power ?? 0 });
  }
  return orig.call(this, s, dmg, ev, source);
};
process.on('exit', () => {
  const avg = (a: number[]) => (a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : 0);
  for (const k of ['normal', 'elite', 'boss']) {
    const r = rows.filter((x) => x.kind === k);
    console.log(`${k.padEnd(7)} n=${String(r.length).padStart(5)}  dmg avg ${avg(r.map((x) => x.dmg))}  target hp avg ${avg(r.map((x) => x.hp))}  hero atk ${avg(r.map((x) => x.atk))} power ${avg(r.map((x) => x.pow))}`);
  }
  // by hero attack bucket (normal targets)
  const n = rows.filter((x) => x.kind === 'normal');
  for (const [lo, hi] of [[0, 4], [5, 8], [9, 12], [13, 99]]) {
    const r = n.filter((x) => x.atk >= lo && x.atk <= hi);
    if (r.length) console.log(`  atk ${lo}-${hi}: n=${r.length} dmg avg ${avg(r.map((x) => x.dmg))} power avg ${avg(r.map((x) => x.pow))}`);
  }
});
await import('./meta_sim');
