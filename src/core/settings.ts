// Persistent player settings (per browser). Storage can be unavailable
// (private mode, sandboxed iframes), so every access is guarded.
export type Lang = 'en' | 'de' | 'ru' | 'pl' | 'zh';
/** All languages in the order of the settings window (v0.24). */
export const LANGS: { id: Lang; name: string }[] = [
  { id: 'en', name: 'English' }, { id: 'de', name: 'Deutsch' }, { id: 'ru', name: 'Русский' }, { id: 'pl', name: 'Polski' }, { id: 'zh', name: '简体中文' },
];

/** Language of the browser if the game has it, otherwise English. */
function browserLang(): Lang {
  const n = (navigator.language ?? 'en').toLowerCase().slice(0, 2);
  return (LANGS.find((l) => l.id === n)?.id) ?? 'en';
}

export interface Settings {
  lang: Lang;
  musicVolume: number; // 0..1
  sfxVolume: number;   // 0..1
  textSize: number;    // 0 normal, 1 large, 2 very large
  tactics: boolean;    // set up the army before each battle (v0.18)
}

const KEY = 'hexlegacy.settings.v1';

const defaults: Settings = {
  lang: browserLang(),
  musicVolume: 0.6,
  sfxVolume: 0.8,
  // phones (short side under 600 px): very large text, the 1920×1080 screen is shrunk to about a third (v0.21)
  textSize: isPhone() ? 2 : 0,
  tactics: true,
};

function isPhone(): boolean {
  try {
    return matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 600;
  } catch { return false; }
}

function load(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = { ...defaults, ...JSON.parse(raw) } as Settings;
      if (!LANGS.some((l) => l.id === s.lang)) s.lang = defaults.lang;
      return s;
    }
  } catch { /* ignore */ }
  return { ...defaults };
}

export const settings: Settings = load();

export function saveSettings(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch { /* ignore */ }
}
