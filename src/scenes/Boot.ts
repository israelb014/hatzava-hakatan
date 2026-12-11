import Phaser from 'phaser';
import { buildAtlas } from '../art/svg';
import { uiSprites } from '../art/uikit';
import { preloadArt, registerArt } from '../art/sprites';
import { loadTextureCache, saveTextureCache } from '../art/texcache';
import { VERSION, DEBUG } from '../core';


export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  /** הציורים נטענים מקבצים (אחרי שה-service worker שמר אותם, גם בלי אינטרנט) */
  preload() {
    const arc = document.getElementById('boot-arc');
    this.load.on('progress', (p: number) => arc?.setAttribute('stroke-dashoffset', String(314 * (1 - p * 0.5))));
    preloadArt(this);
  }

  create() {
    void this.build();
  }

  private async build() {
    const arc = document.getElementById('boot-arc');
    const prog = (p: number) => arc?.setAttribute('stroke-dashoffset', String(314 * (1 - 0.5 - p * 0.5)));
    const defs = uiSprites();
    const t0 = performance.now();
    const cached = await loadTextureCache(this, VERSION);
    if (cached) {
      prog(0.9);
      this.finish(t0, true);
      return;
    }
    await buildAtlas(this, defs, prog);
    this.finish(t0, false);
    // שומרים את הטקסטורות במטמון ברקע, להפעלה הבאה
    const keys = this.textures.getTextureKeys().filter((k) => /^atlas\d+$/.test(k));
    setTimeout(() => void saveTextureCache(this, VERSION, keys), 1500);
  }

  private finish(t0: number, cached: boolean) {
    registerArt(this);
    this.makeDigits();
    (window as unknown as { __bootMs: number; __bootCached: boolean }).__bootMs = Math.round(performance.now() - t0);
    (window as unknown as { __bootCached: boolean }).__bootCached = cached;
    document.getElementById('boot-arc')?.setAttribute('stroke-dashoffset', '0');
    document.getElementById('boot')?.classList.add('hidden');
    // מצב בדיקה: קפיצה ישירה למסך או לשלב
    const sc = DEBUG?.get('scene') ?? (DEBUG?.has('level') ? 'Battle' : null);
    if (sc) {
      const level = Number(DEBUG!.get('level') ?? 1);
      const mode = DEBUG!.get('mode') ?? 'normal';
      const region = DEBUG!.get('region');
      this.scene.start(sc, sc === 'Map' ? { focus: region !== null ? [1, 13, 25, 37, 49][Number(region)] : undefined, mode } : { level, mode });
      return;
    }
    this.scene.start('Home');
  }

  /** גופן ספרות מהיר למספרי הנזק */
  private makeDigits() {
    const chars = '0123456789+-';
    const cw = 30;
    const ch = 44;
    const c = document.createElement('canvas');
    c.width = cw * chars.length;
    c.height = ch;
    const ctx = c.getContext('2d')!;
    ctx.font = '900 34px Rubik, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    for (let i = 0; i < chars.length; i++) {
      const x = i * cw + cw / 2;
      ctx.lineWidth = 7;
      ctx.strokeStyle = '#3a2415';
      ctx.strokeText(chars[i], x, ch / 2 + 2);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(chars[i], x, ch / 2 + 2);
    }
    if (this.textures.exists('digits')) this.textures.remove('digits');
    this.textures.addCanvas('digits', c);
    const cfg = { image: 'digits', width: cw, height: ch, chars, charsPerRow: chars.length, 'offset.x': 0, 'offset.y': 0, 'spacing.x': 0, 'spacing.y': 0, lineSpacing: 0 };
    this.cache.bitmapFont.add('digits', Phaser.GameObjects.RetroFont.Parse(this, cfg as unknown as Phaser.Types.GameObjects.BitmapText.RetroFontConfig));
  }
}
