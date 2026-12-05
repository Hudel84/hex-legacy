import Phaser from 'phaser';
import { loadLangFonts } from '../core/fonts';
import { langText } from '../core/i18n';
import { settings } from '../core/settings';

/** Waits for the web fonts so Phaser text renders with the right font from the start (incl. the language's letters). */
export class BootScene extends Phaser.Scene {
  constructor() { super('Boot'); }

  create(): void {
    loadLangFonts(settings.lang, langText(settings.lang)).then(() => this.scene.start('Preload'));
  }
}
