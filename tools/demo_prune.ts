// Removes from a demo build (dist-demo) the art and sound that the demo can never show:
// units, heroes and buildings of the locked peoples, the biomes, bosses, elites and creatures of acts 2 and 3,
// the music of acts 2 and 3 and of the final battle.
// Usage: npx tsx tools/demo_prune.ts dist-demo
import fs from 'node:fs';
import path from 'node:path';
import units from '../src/data/units.json';
import { DEMO_FACTIONS, DEMO_LAST_ACT } from '../src/core/demo';

const dist = process.argv[2] ?? 'dist-demo';
const A = path.join(dist, 'assets');
if (!fs.existsSync(A)) throw new Error(`${A} not found`);

const PEOPLES = ['human', 'undead', 'elf', 'dwarf', 'orc', 'demon'];
const PEOPLE_DIR: Record<string, string> = { human: 'humans', undead: 'undead', elf: 'elves', dwarf: 'dwarves', orc: 'orcs', demon: 'demons' };
const locked = PEOPLES.filter((f) => !DEMO_FACTIONS.includes(f));
if (DEMO_LAST_ACT !== 1) throw new Error('demo_prune knows act 1 only');

// ---- what act 1 can show: read from the encounter tables ----
const enc = fs.readFileSync('src/run/encounters.ts', 'utf8');
const ids = (s: string): string[] => [...s.matchAll(/'((?:neutral|elf|orc|dwarf|demon|human|undead|boss|elite|summon)_[a-z0-9_]+)'/g)].map((m) => m[1]);
const block = (start: string, end: string): string => { const i = enc.indexOf(start); const j = enc.indexOf(end, i); if (i < 0 || j < 0) throw new Error(`block ${start}`); return enc.slice(i, j); };
const ACT1_BIOMES = ['meadows', 'autumn_forest', 'rocky_coast'];
const LATE_BIOMES = ['swamp_ruins', 'graveyard', 'snowy_pass', 'volcanic', 'crystal_cavern', 'demon_wasteland'];
const groups = block('const GROUPS', 'const BIOME_GROUPS') + block('// the other peoples', 'const ELITES');
const late = block('const BIOME_GROUPS', '// the other peoples');
const bossLines = block('const BOSSES', 'export const bossOf').split('\n');
const elites = block('const ELITES', '/** Boss of each biome');
const act1Elites = ids(elites.split('\n').find((l) => l.trim().startsWith('1:'))!);
const keep = new Set<string>([
  ...ids(groups),
  ...bossLines.filter((l) => ACT1_BIOMES.some((b) => l.trim().startsWith(`${b}:`))).flatMap(ids),
  ...act1Elites, ...act1Elites.flatMap((e) => ids(elites.split('\n').find((l) => l.trim().startsWith(`${e}:`)) ?? '')),
  'neutral_treasure_goblin',
]);
// creatures named anywhere else in the game (events, spells, items, ...) stay
const other = fs.readdirSync('src', { recursive: true }).map(String).filter((f) => f.endsWith('.ts') && !f.endsWith('encounters.ts'))
  .map((f) => fs.readFileSync(path.join('src', f), 'utf8')).join('\n');
const lateOnly = new Set([...ids(late), ...bossLines.filter((l) => LATE_BIOMES.some((b) => l.trim().startsWith(`${b}:`))).flatMap(ids),
  ...ids(elites).filter((e) => e.startsWith('elite_') && !act1Elites.includes(e)), 'boss_final_void_god', 'summon_void_spawn', 'summon_void_eye_tentacle']
  .filter((id) => !keep.has(id) && !(id.startsWith('neutral_') && other.includes(`'${id}'`))));
// units of the locked peoples that are not act-1 enemies
const lockedUnits = Object.entries(units as Record<string, { faction: string }>)
  .filter(([id, u]) => locked.includes(u.faction) && !keep.has(id)).map(([id]) => id);
const drop = new Set([...lateOnly, ...lockedUnits].filter((id) => !id.startsWith('human_') && !id.startsWith('undead_')));

// ---- file rules ----
const lateBiomeFile = /(act2|act3)_|cursed_graveyard|amb_(swamp_ruins|graveyard|snowy_pass|volcanic|crystal_cavern|demon_wasteland)/;
const lockedHero = new RegExp(`(^|_)(${locked.join('|')})_hero_`);
const lockedMap = new RegExp(`map_hero_(${locked.map((f) => PEOPLE_DIR[f]).join('|')})_`);
const lockedBuilding = new RegExp(`icon_building_(${locked.join('|')})_`);
const lateMusic = /^(mus_map_act[23]|mus_battle_final)\./;

function gone(rel: string): boolean {
  const f = path.basename(rel);
  const stem = f.replace(/\.[a-z0-9]+$/, '');
  for (const id of drop) if (stem === id || stem.startsWith(`anim_${id}_`) || stem === `portrait_${id}` || stem.startsWith(`${id}_`)) return true;
  if (/^(backgrounds|map\/biomes|audio\/ambient)\//.test(rel) && lateBiomeFile.test(f)) return true;
  if (lockedHero.test(f) || lockedMap.test(f) || lockedBuilding.test(f)) return true;
  if (rel.startsWith('audio/music/') && lateMusic.test(f)) return true;
  return false;
}

let n = 0, bytes = 0;
const removed: string[] = [];
for (const rel of fs.readdirSync(A, { recursive: true }).map(String)) {
  const p = path.join(A, rel);
  if (!fs.statSync(p).isFile() || !gone(rel.split(path.sep).join('/'))) continue;
  bytes += fs.statSync(p).size; n++; removed.push(rel);
  fs.rmSync(p);
}
fs.writeFileSync(path.join(dist, 'demo_removed.txt'), removed.sort().join('\n') + '\n');
console.log(`demo: removed ${n} files (${(bytes / 1e6).toFixed(1)} MB), list in ${dist}/demo_removed.txt`);
