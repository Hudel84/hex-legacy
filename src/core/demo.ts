// Demo build (npm run build:demo): act 1 only, two peoples, own save slots.
// The full game is the same code with DEMO = false.

export const DEMO: boolean = (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_DEMO === '1';
/** Peoples that can be played in the demo. */
export const DEMO_FACTIONS: readonly string[] = ['human', 'undead'];
/** The demo ends after the boss of this act. */
export const DEMO_LAST_ACT = 1;

/** Is this people playable (always true in the full game)? */
export const factionOpen = (f: string): boolean => !DEMO || DEMO_FACTIONS.includes(f) || !PEOPLES.includes(f);
const PEOPLES = ['human', 'undead', 'elf', 'dwarf', 'orc', 'demon'];
/** Save slot names: the demo never touches the saves of the full game. */
export const storeKey = (key: string): string => (DEMO ? `${key}.demo` : key);
