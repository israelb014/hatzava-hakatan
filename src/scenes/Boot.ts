import Phaser from 'phaser';
import { buildAtlas, buildTexture } from '../art/svg';
import { charSprites } from '../art/chars';
import { uiSprites } from '../art/uikit';
import { regionArt, interiorArt, mapArt, mapRegionW, BG_W, INTERIOR_W, SKY_COLORS, SKY_BOSS } from '../art/bg';
import { REGIONS } from '../game/data';
import { loadTextureCache, saveTextureCache } from '../art/texcache';
import { VERSION } from '../core';


export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  create() {
    void this.build();
  }

  private async build() {
    const arc = document.getElementById('boot-arc');
    const prog = (p: number) => arc?.setAttribute('stroke-dashoffset', String(314 * (1 - p)));
    const defs = [...charSprites(), ...uiSprites()];
    const t0 = performance.now();
    const cached = await loadTextureCache(this, VERSION);
    if (cached) {
      prog(0.9);
      this.finish(t0, true);
      return;
    }
    await buildAtlas(this, defs, (p) => prog(p * 0.7));
    let done = 0;
    const jobs: Promise<void>[] = [];
    const step = () => prog(0.7 + (++done / (REGIONS.length * 4 + 1)) * 0.3);
    for (let r = 0; r < REGIONS.length; r++) {
      const a = regionArt(r);
      jobs.push(buildTexture(this, `far${r}`, BG_W, a.farH, a.far).then(step));
      jobs.push(buildTexture(this, `mid${r}`, BG_W, a.midH, a.mid).then(step));
      jobs.push(buildTexture(this, `ground${r}`, BG_W, a.groundH, a.ground).then(step));
      jobs.push(buildTexture(this, `map${r}`, mapRegionW(r), 720, mapArt(r)).then(step));
    }
    jobs.push(buildTexture(this, 'interior', INTERIOR_W, 720, interiorArt()).then(step));
    await Promise.all(jobs);
    this.finish(t0, false);
    // שומרים את הטקסטורות במטמון ברקע, להפעלה הבאה
    const keys = this.textures.getTextureKeys().filter((k) => /^(atlas\d+|far\d|mid\d|ground\d|map\d|interior)$/.test(k));
    setTimeout(() => void saveTextureCache(this, VERSION, keys), 1500);
  }

  private finish(t0: number, cached: boolean) {
    SKY_COLORS.forEach((c, r) => this.makeSky(`sky${r}`, c));
    this.makeSky('skyboss', SKY_BOSS);
    this.makeDigits();
    (window as unknown as { __bootMs: number; __bootCached: boolean }).__bootMs = Math.round(performance.now() - t0);
    (window as unknown as { __bootCached: boolean }).__bootCached = cached;
    document.getElementById('boot-arc')?.setAttribute('stroke-dashoffset', '0');
    document.getElementById('boot')?.classList.add('hidden');
    this.scene.start('Home');
  }

  /** שמיים מצוירים: מעבר צבעים אנכי חלק, נמתח לכל רוחב המסך */
  private makeSky(key: string, colors: string[]) {
    const c = document.createElement('canvas');
    c.width = 8;
    c.height = 256;
    const ctx = c.getContext('2d')!;
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    colors.forEach((col, i) => g.addColorStop(i / (colors.length - 1), col));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 8, 256);
    if (this.textures.exists(key)) this.textures.remove(key);
    this.textures.addCanvas(key, c);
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
