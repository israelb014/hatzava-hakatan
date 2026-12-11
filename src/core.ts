// מצב גלובלי, מעבר בין מסכים ושמירה
import Phaser from 'phaser';
import { type Save, loadSaveFull, storeSave, newSave } from './game/save';
import { UNIT_IDS, SLOTS, LEVEL_COUNT } from './game/data';
import { ensureDaily, makeItem } from './game/economy';
import { audio } from './audio';

declare const __APP_VERSION__: string;
export const VERSION: string = __APP_VERSION__;
export const W = 1280;
export const H = 720;

/**
 * אזור התצוגה. מערכת הצירים של התוכן המרכזי נשארת 0..1280, והמסך מתרחב
 * באופן סימטרי לשני הצדדים במסכים רחבים: הטווח הנראה הוא [-ex, 1280 + ex].
 */
export const V = { w: 1280, ex: 0, safeL: 0, safeR: 0 };
/** עיגון לקצה השמאלי / הימני של המסך (כולל שוליים בטוחים למגרעת ולפינות מעוגלות) */
export const L = (x: number) => x - V.ex + V.safeL;
export const R = (x: number) => x + V.ex - V.safeR;

const MAX_W = 1760; // עד יחס של בערך 22:9
let nativeInsets = { l: 0, r: 0 };

function cssInset(side: 'left' | 'right'): number {
  const d = document.createElement('div');
  d.style.cssText = `position:fixed;visibility:hidden;pointer-events:none;padding-${side}:env(safe-area-inset-${side},0px)`;
  document.body.appendChild(d);
  const v = parseFloat(getComputedStyle(d).getPropertyValue(`padding-${side}`)) || 0;
  d.remove();
  return v;
}

/** מחשב מחדש את מידות התצוגה לפי החלון. מחזיר true אם משהו השתנה */
export function computeView(): boolean {
  const ww = Math.max(window.innerWidth, window.innerHeight);
  const wh = Math.max(1, Math.min(window.innerWidth, window.innerHeight));
  const w = Math.round(Math.min(MAX_W, Math.max(W, (H * ww) / wh)) / 2) * 2;
  const ex = (w - W) / 2;
  // המרה מפיקסלים של CSS ליחידות עיצוב
  const k = Math.max(H / wh, w / ww);
  const base = ex > 0 ? 14 : 0;
  const cap = ex + 0;
  const safeL = Math.min(cap, Math.max(base, Math.max(cssInset('left'), nativeInsets.l) * k));
  const safeR = Math.min(cap, Math.max(base, Math.max(cssInset('right'), nativeInsets.r) * k));
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const res = Math.round(Math.min(1.5, Math.max(1, (wh * dpr) / H)) * 100) / 100;
  const changed = w !== V.w || res !== G.res || Math.abs(safeL - V.safeL) > 1 || Math.abs(safeR - V.safeR) > 1;
  V.w = w;
  V.ex = ex;
  V.safeL = safeL;
  V.safeR = safeR;
  G.res = res;
  return changed;
}

/** נקרא מהמעטפת של אנדרואיד עם שולי המגרעת בפיקסלים פיזיים */
export function setNativeInsets(l: number, r: number) {
  const dpr = window.devicePixelRatio || 1;
  nativeInsets = { l: l / dpr, r: r / dpr };
}

export const G = {
  save: null as unknown as Save,
  /** יחס רזולוציה פנימי (1 עד 1.5) */
  res: 1,
  transitioning: false,
  /** מספר החיילים שעברו למילואים בהמרת שמירה ישנה (להצגת הודעה חד-פעמית) */
  movedToReserve: 0,
  /** כפתור החזרה של אנדרואיד: מחזיר true אם המסך הנוכחי טיפל בו */
  onBack: null as null | (() => boolean),
};

/**
 * מצב בדיקה לדפדפן בלבד: ?debug&level=N[&mode=hard|daily][&save=full]
 * קופץ ישר לשלב לצורך צילומי מסך. בזמן מצב בדיקה שום דבר לא נכתב לשמירה.
 */
export const DEBUG: URLSearchParams | null = (() => {
  try {
    const q = new URLSearchParams(location.search);
    if (!q.has('debug')) return null;
    const w = window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } };
    if (w.Capacitor?.isNativePlatform?.() || /electron/i.test(navigator.userAgent)) return null;
    return q;
  } catch {
    return null;
  }
})();

/** שמירה מדומה בזיכרון למצב בדיקה (התקדמות מלאה) */
function debugFullSave(): Save {
  const s = newSave();
  s.gold = 98765;
  s.gems = 432;
  s.heroLvl = 34;
  s.heroXp = 120;
  s.tutorialDone = true;
  s.stars = new Array(LEVEL_COUNT).fill(3);
  s.stars[LEVEL_COUNT - 1] = 0;
  s.stars[LEVEL_COUNT - 2] = 2;
  for (const id of UNIT_IDS) s.units[id] = { lvl: 12, count: 4 };
  s.units.giant.count = 2;
  for (let i = 0; i < SLOTS.length; i++) {
    s.equip[SLOTS[i]] = makeItem(s.nextItemId++, SLOTS[i], (i + 1) % 5, 40);
  }
  for (let i = 0; i < 10; i++) s.inv.push(makeItem(s.nextItemId++, SLOTS[i % SLOTS.length], (i + 2) % 5, 30));
  return s;
}

export function initSave() {
  const full = DEBUG?.get('save') === 'full';
  const { save, fromVersion } = full ? { save: debugFullSave(), fromVersion: 3 } : loadSaveFull(localStorage);
  G.save = save;
  // שמירה מגרסה 1: חיילים שחרגו מהקיבולת עברו למילואים - מציגים הודעה פעם אחת
  if (fromVersion === 1) for (const id of UNIT_IDS) G.movedToReserve += G.save.reserve[id];
  ensureDaily(G.save);
  audio.sfxOn = G.save.settings.sfx;
  audio.musicOn = G.save.settings.music;
  audio.setVolumes(G.save.settings.musicVol, G.save.settings.sfxVol);
  persist();
}

export function persist() {
  if (DEBUG) return;
  storeSave(localStorage, G.save);
}

export function setupScene(scene: Phaser.Scene) {
  const cam = scene.cameras.main;
  cam.setZoom(G.res);
  cam.centerOn(W / 2, H / 2);
  // מעבר רך: דהייה פנימה עם התקרבות קלה
  cam.fadeIn(260, 24, 14, 8);
  cam.setZoom(G.res * 1.025);
  scene.tweens.add({ targets: cam, zoom: G.res, duration: 320, ease: 'Cubic.Out' });
  G.transitioning = false;
  scene.input.setTopOnly(true);
  // כפתור החזרה של אנדרואיד: ממסכי המשנה חוזרים למחנה; במחנה האפליקציה עוברת לרקע
  const key = scene.scene.key;
  if (key !== 'Battle') G.onBack = key === 'Home' ? null : () => (go(scene, 'Home'), true);
}

export function go(scene: Phaser.Scene, key: string, data?: object) {
  if (G.transitioning) return;
  G.transitioning = true;
  persist();
  ensureDaily(G.save);
  const cam = scene.cameras.main;
  cam.fadeOut(190, 24, 14, 8);
  scene.tweens.add({ targets: cam, zoom: G.res * 0.985, duration: 190, ease: 'Quad.In' });
  cam.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => scene.scene.start(key, data));
}

export const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
