// Web fonts (v0.24: five languages). Canvas text takes letters a font lacks from the next font in the list
// (theme.ts): Cinzel/Alegreya for Latin, latin-ext for Polish, Alegreya (SC) for Cyrillic, Noto Serif SC for Chinese.
// The browser only downloads the parts (unicode ranges) whose letters are needed; loadLangFonts waits for them,
// because Phaser draws text once and would keep a fallback font.
import '@fontsource/cinzel/latin-700.css';
import '@fontsource/cinzel/latin-900.css';
import '@fontsource/cinzel/latin-ext-700.css';
import '@fontsource/cinzel/latin-ext-900.css';
import '@fontsource/alegreya/latin-400.css';
import '@fontsource/alegreya/latin-700.css';
import '@fontsource/alegreya/latin-ext-400.css';
import '@fontsource/alegreya/latin-ext-700.css';
import '@fontsource/alegreya/cyrillic-400.css';
import '@fontsource/alegreya/cyrillic-700.css';
import '@fontsource/alegreya-sc/cyrillic-700.css';
import '@fontsource/alegreya-sc/cyrillic-900.css';
import '@fontsource/noto-serif-sc/400.css';
import '@fontsource/noto-serif-sc/700.css';
import type { Lang } from './settings';

const BASE = ['700 32px Cinzel', '900 32px Cinzel', '400 32px Alegreya', '700 32px Alegreya'];

/** Load the fonts (and font parts) a language needs. `text`: all texts of the language (decides which Chinese parts). */
export function loadLangFonts(lang: Lang, text = ''): Promise<void> {
  const jobs: [string, string?][] = BASE.map((f) => [f]);
  if (lang === 'pl') {
    const s = 'ĄĆĘŁŃÓŚŹŻąćęłńóśźż';
    jobs.push(['700 32px Cinzel', s], ['900 32px Cinzel', s], ['400 32px Alegreya', s], ['700 32px Alegreya', s]);
  }
  if (lang === 'ru') {
    const s = 'АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯабвгдеёжзийклмнопрстуфхцчшщъыьэюя';
    jobs.push(['700 32px "Alegreya SC"', s], ['900 32px "Alegreya SC"', s], ['400 32px Alegreya', s], ['700 32px Alegreya', s]);
  }
  if (lang === 'zh') {
    const s = [...new Set(text)].filter((c) => c.charCodeAt(0) > 0x2000).join('') || '汉字';
    jobs.push(['400 32px "Noto Serif SC"', s], ['700 32px "Noto Serif SC"', s]);
  }
  return Promise.all(jobs.map(([f, s]) => document.fonts.load(f, s)))
    .then(() => undefined)
    .catch(() => undefined);
}
