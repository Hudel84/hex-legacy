import en from '../i18n/en.json';
import de from '../i18n/de.json';
import ru from '../i18n/ru.json';
import pl from '../i18n/pl.json';
import zh from '../i18n/zh.json';
import { settings, saveSettings, type Lang } from './settings';
import { IS_TOUCH } from './mobile';
import { loadLangFonts } from './fonts';

const tables: Record<Lang, Record<string, string>> = { en, de, ru, pl, zh };

/** Translate a key. English is the fallback; missing keys show as [key]. On touch devices `<key>.touch` wins (tap instead of click). */
export function t(key: string, vars: Record<string, string | number> = {}): string {
  const tk = IS_TOUCH ? `${key}.touch` : '';
  const s = (tk && (tables[settings.lang][tk] ?? tables.en[tk])) || (tables[settings.lang][key] ?? tables.en[key] ?? `[${key}]`);
  return s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? `{${k}}`));
}

/** All texts of a language in one string (which letters the fonts must have). */
export function langText(lang: Lang): string {
  return lang === 'zh' ? Object.values(tables.zh).join('') : '';
}

/** Switch the language; resolves when its fonts are loaded (Chinese/Cyrillic parts load on demand, v0.24). */
export function setLang(lang: Lang): Promise<void> {
  settings.lang = lang;
  saveSettings();
  return loadLangFonts(lang, langText(lang));
}
