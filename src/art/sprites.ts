// אמנות מצוירת: דמויות, אפקטים, פריטים, אייקונים ורקעים מתוך public/assets/art.
// הקובץ manifest.json מגדיר לכל ציור את גודלו ואת הכיוון שאליו הוא פונה.
import Phaser from 'phaser';
import manifest from '../../public/assets/art/manifest.json';
import { FRAMES } from './svg';

interface SpriteInfo {
  file: string;
  w: number;
  h: number;
  faces?: 'right' | 'left' | 'front';
}
interface BgInfo {
  file: string;
  region: number;
  groundY: number;
  w: number;
  h: number;
}

export const SPRITES = manifest.sprites as Record<string, SpriteInfo>;
const BGS = manifest.backgrounds as Record<string, BgInfo>;
const BASE = 'assets/art/';

/** שם הרקע של כל אזור, לפי הסדר של REGIONS */
export const REGION_BG: string[] = [];
for (const [key, b] of Object.entries(BGS)) REGION_BG[b.region] = key;
export const bgInfo = (region: number): BgInfo => BGS[REGION_BG[region] ?? REGION_BG[0]];

/**
 * תיקון ידני לקו הקרקע של כל רקע (שבר מגובה התמונה), אחרי בדיקה בצילומי מסך.
 * הערך ב-manifest הוא הערכה בלבד.
 */
const GROUND_FIX: Record<string, number> = {};
export const groundYOf = (region: number) => {
  const key = REGION_BG[region] ?? REGION_BG[0];
  return GROUND_FIX[key] ?? BGS[key].groundY;
};

const BOSSES = new Set(['impking', 'spirit', 'icegiant', 'lord', 'sultan']);
const ENEMY_KINDS = new Set(['imp', 'skel', 'darcher', 'brute', 'scorp', 'shaman', 'golem']);

/** מפתח הציור של סוג דמות (hero / מזהה יחידה / מזהה אויב) */
export function charKey(kind: string): string {
  if (kind === 'hero') return 'unit_hero';
  if (BOSSES.has(kind)) return 'boss_' + kind;
  if (ENEMY_KINDS.has(kind)) return 'enemy_' + kind;
  return 'unit_' + kind;
}

/** גובה הדמות בקרב ביחידות עיצוב. חייל רגיל הוא 1; ענקים 1.6, בוסים 2.4, הגיבור 1.15 */
export const SOLDIER_H = 92;
const REL_H: Record<string, number> = {
  hero: 1.15,
  giant: 1.6,
  brute: 1.6,
  golem: 1.6,
  guardian: 1.08,
  imp: 0.86,
  scorp: 0.8,
  impking: 2.4,
  spirit: 2.4,
  icegiant: 2.4,
  lord: 2.4,
  sultan: 2.4,
};
/** הגדלה מרבית ביחס לגודל המקורי של הציור */
export const MAX_UPSCALE = 1.3;

/** קנה המידה של דמות בקרב (מוגבל ל-1.3 מהגודל המקורי) */
export function charScale(kind: string, k = 1): number {
  const sp = SPRITES[charKey(kind)];
  const want = (SOLDIER_H * (REL_H[kind] ?? 1) * k) / sp.h;
  return Math.min(MAX_UPSCALE, want);
}

/** האם צריך להפוך את הציור כדי שיפנה לכיוון dir (1 = ימינה, -1 = שמאלה) */
export function flipFor(key: string, dir: number): boolean {
  const f = SPRITES[key]?.faces;
  if (!f || f === 'front') return false;
  return (f === 'right') !== dir >= 0;
}

export const isFloating = (kind: string) => kind === 'spirit' || kind === 'sultan';
export const isBoss = (kind: string) => BOSSES.has(kind);

export function preloadArt(scene: Phaser.Scene) {
  for (const [key, sp] of Object.entries(SPRITES)) scene.load.image(key, BASE + sp.file);
  for (const [key, b] of Object.entries(BGS)) scene.load.image(key, BASE + b.file);
}

/**
 * אייקונים שהמשחק מכיר בשמות הישנים מקבלים את הציור החדש.
 * הגודל מחושב כך שהאייקון ממלא ריבוע של 44 יחידות, כמו האייקונים הקודמים.
 */
const ALIASES: Record<string, string> = {
  coin: 'icon_coin',
  gem: 'icon_gem',
  ic_potion: 'icon_potion',
  ic_chest: 'icon_chest_closed',
};

/** רושם את הציורים כמסגרות שאפשר ליצור עם img() ו-setFrame() */
export function registerArt(scene: Phaser.Scene) {
  for (const [key, sp] of Object.entries(SPRITES)) {
    const tex = scene.textures.get(key);
    tex.setFilter(Phaser.Textures.FilterMode.LINEAR);
    const icon = key.startsWith('icon_') || key.startsWith('item_');
    FRAMES[key] = { tex: key, scale: icon ? Math.max(sp.w, sp.h) / 44 : 1, ox: 0.5, oy: 0.5 };
  }
  for (const [alias, key] of Object.entries(ALIASES)) {
    const sp = SPRITES[key];
    const tex = scene.textures.get(key);
    if (!tex.has(alias)) tex.add(alias, 0, 0, 0, sp.w, sp.h);
    FRAMES[alias] = { tex: key, scale: Math.max(sp.w, sp.h) / 44, ox: 0.5, oy: 0.5 };
  }
  makePortraits(scene);
  makeBackdrops(scene);
}

/** ריבוע החיתוך של הפנים בכל ציור (שברים מרוחב/גובה התמונה): x, y, גודל ביחס לרוחב */
const FACE: Record<string, [number, number, number]> = {
  unit_hero: [0.46, 0.27, 0.42],
};

/** דיוקן עגול של הגיבור לטבעת בפינה */
function makePortraits(scene: Phaser.Scene) {
  for (const key of Object.keys(FACE)) {
    const name = 'por_' + key.replace(/^unit_/, '');
    if (scene.textures.exists(name)) continue;
    const src = scene.textures.get(key).getSourceImage() as HTMLImageElement;
    const sp = SPRITES[key];
    const [fx, fy, fs] = FACE[key];
    const S = 160;
    const c = document.createElement('canvas');
    c.width = S;
    c.height = S;
    const ctx = c.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    ctx.beginPath();
    ctx.arc(S / 2, S / 2, S / 2 - 1, 0, Math.PI * 2);
    ctx.clip();
    const g = ctx.createRadialGradient(S / 2, S * 0.35, 4, S / 2, S / 2, S / 2);
    g.addColorStop(0, '#bfe6ff');
    g.addColorStop(1, '#3f7fc0');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    const side = fs * sp.w;
    ctx.drawImage(src, fx * sp.w - side / 2, fy * sp.h - side / 2, side, side, 0, 0, S, S);
    scene.textures.addCanvas(name, c);
    FRAMES[name] = { tex: name, scale: S / 64, ox: 0.5, oy: 0.5 };
  }
}

/**
 * רקע מטושטש: מקטינים ומגדילים חזרה (טשטוש רך שעובד בכל דפדפן), ומכהים.
 * bgs_<r> - טשטוש עדין למחנה; bgb_<r> - טשטוש חזק לתפריטים ולמפה.
 */
function makeBackdrops(scene: Phaser.Scene) {
  for (let r = 0; r < REGION_BG.length; r++) {
    const key = REGION_BG[r];
    const src = scene.textures.get(key).getSourceImage() as HTMLImageElement;
    const b = BGS[key];
    for (const [name, k, dark] of [
      [`bgs_${r}`, 3, 0.18],
      [`bgb_${r}`, 7, 0.38],
    ] as [string, number, number][]) {
      if (scene.textures.exists(name)) continue;
      const w = 896;
      const h = Math.round((w * b.h) / b.w);
      const small = document.createElement('canvas');
      small.width = Math.round(w / k);
      small.height = Math.round(h / k);
      const sctx = small.getContext('2d')!;
      sctx.imageSmoothingQuality = 'high';
      sctx.drawImage(src, 0, 0, small.width, small.height);
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d')!;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(small, 0, 0, w, h);
      // שוב, לטשטוש חלק יותר
      sctx.clearRect(0, 0, small.width, small.height);
      sctx.drawImage(c, 0, 0, small.width, small.height);
      ctx.drawImage(small, 0, 0, w, h);
      ctx.fillStyle = `rgba(28, 16, 8, ${dark})`;
      ctx.fillRect(0, 0, w, h);
      // הצללה בשוליים
      const v = ctx.createRadialGradient(w / 2, h * 0.45, h * 0.3, w / 2, h / 2, w * 0.62);
      v.addColorStop(0, 'rgba(0,0,0,0)');
      v.addColorStop(1, 'rgba(18,10,5,0.55)');
      ctx.fillStyle = v;
      ctx.fillRect(0, 0, w, h);
      scene.textures.addCanvas(name, c);
    }
  }
}

/** תמונת דמות שממלאת תיבה (לתצוגות מקדימות ורשימות), בלי להגדיל מעבר ל-1.3 */
export function charIcon(scene: Phaser.Scene, x: number, y: number, kind: string, box: number, dir = 0): Phaser.GameObjects.Image {
  const key = charKey(kind);
  const sp = SPRITES[key];
  const s = Math.min(MAX_UPSCALE, box / Math.max(sp.w, sp.h));
  const im = scene.add.image(x, y, key).setScale(s);
  if (dir !== 0) im.setFlipX(flipFor(key, dir));
  return im;
}
