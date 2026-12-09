// שמירה אמיתית מהגרסה המשוחררת 1.0.5 (נוצרה במשחק עצמו אחרי ניצחון בכל 48 השלבים)
// חייבת להיטען בגרסה החדשה בלי לאבד כלום.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { loadSaveFull, loadSave, storeSave, sanitize, exportCode, importCode, backupKey, SAVE_KEY, SAVE_VERSION, type Storage } from '../src/game/save';
import { CAMPAIGN_END, LEVEL_COUNT, type UnitId } from '../src/game/data';
import * as E from '../src/game/economy';
import * as M from '../src/game/modes';

const RAW = readFileSync(new URL('./fixtures/save-1.0.5.json', import.meta.url), 'utf8');
const OLD = JSON.parse(RAW);
const OLD_UNITS = Object.keys(OLD.units) as UnitId[];

function mem(init: Record<string, string> = {}): Storage & { data: Record<string, string> } {
  const data = { ...init };
  return { data, getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => void (data[k] = v), removeItem: (k) => void delete data[k] };
}

/** אותה שמירה אמיתית, עם התקדמות "משוחקת" יותר (צבא, מילואים, ציוד, הישגים והגדרות) */
function played(): Record<string, unknown> {
  const s = JSON.parse(RAW);
  s.units = { sword: { lvl: 22, count: 12 }, archer: { lvl: 20, count: 12 }, spear: { lvl: 14, count: 8 }, mage: { lvl: 9, count: 6 }, healer: { lvl: 8, count: 4 }, samurai: { lvl: 7, count: 4 }, giant: { lvl: 6, count: 5 } };
  s.reserve = { sword: 3, archer: 0, spear: 0, mage: 1, healer: 0, samurai: 2, giant: 4 };
  s.equip.weapon = s.inv[0] ?? null;
  s.skills = [7, 4, 5];
  s.ach = { kills: 3, levels: 5, stars: 4, boss: 4, hero: 3 };
  s.settings = { music: false, sfx: true };
  return s;
}

describe('שמירה מגרסה 1.0.5', () => {
  it('הקובץ באמת מגרסה 1.0.5 עם המערכה כולה', () => {
    expect(OLD.v).toBe(2);
    expect(OLD.stars).toHaveLength(48);
    expect(OLD.stars.every((x: number) => x > 0)).toBe(true);
  });

  it('נטענת עם כל השלבים, הכוכבים, המטבעות והפריטים', () => {
    const st = mem({ [SAVE_KEY]: RAW });
    const { save: s, fromVersion } = loadSaveFull(st);
    expect(fromVersion).toBe(2);
    expect(s.v).toBe(SAVE_VERSION);
    expect(s.stars.slice(0, 48)).toEqual(OLD.stars);
    expect(s.stars.reduce((a, b) => a + b, 0)).toBe(OLD.stars.reduce((a: number, b: number) => a + b, 0));
    expect(s.stars.slice(48)).toEqual(new Array(LEVEL_COUNT - 48).fill(0));
    expect(s.gold).toBe(OLD.gold);
    expect(s.gems).toBe(OLD.gems);
    expect(s.heroLvl).toBe(OLD.heroLvl);
    expect(s.heroXp).toBe(OLD.heroXp);
    expect(s.inv).toEqual(OLD.inv);
    expect(s.equip).toEqual(OLD.equip);
    expect(s.skills).toEqual(OLD.skills);
    expect(s.nextItemId).toBe(OLD.nextItemId);
    expect(s.daily).toEqual(OLD.daily);
    expect(s.stats).toEqual(OLD.stats);
    expect(s.ach).toEqual(OLD.ach);
    expect(s.tutorialDone).toBe(OLD.tutorialDone);
    for (const id of OLD_UNITS) {
      expect(s.units[id]).toEqual(OLD.units[id]);
      expect(s.reserve[id]).toBe(OLD.reserve[id]);
    }
  });

  it('התקדמות משוחקת (צבא, מילואים, ציוד, הישגים, השתקה) נשמרת בדיוק', () => {
    const p = played();
    const s = sanitize(JSON.parse(JSON.stringify(p)));
    for (const id of OLD_UNITS) {
      expect(s.units[id]).toEqual((p.units as Record<string, unknown>)[id]);
      expect(s.reserve[id]).toBe((p.reserve as Record<string, number>)[id]);
    }
    expect(s.equip.weapon).toEqual((p.equip as Record<string, unknown>).weapon);
    expect(s.skills).toEqual([7, 4, 5]);
    expect(s.ach).toEqual(p.ach);
    expect(s.settings.music).toBe(false);
    expect(s.settings.sfx).toBe(true);
    // שדות חדשים מקבלים ברירות מחדל
    expect(s.settings.musicVol).toBeCloseTo(0.8);
    expect(s.hard.stars.every((x) => x === 0)).toBe(true);
    expect(s.challenge.streak).toBe(0);
    expect(s.units.sniper).toEqual({ lvl: 1, count: 0 });
  });

  it('השמירה הגולמית מגובה לפני ההמרה, והגיבוי לעולם לא נדרס', () => {
    const st = mem({ [SAVE_KEY]: RAW });
    loadSaveFull(st);
    expect(st.data[backupKey(2)]).toBe(RAW);
    // אחרי שמירה בגרסה החדשה וטעינה חוזרת - הגיבוי לא משתנה
    storeSave(st, loadSave(st));
    const other = JSON.stringify({ ...OLD, gold: 1 });
    st.setItem(SAVE_KEY, other);
    loadSaveFull(st);
    expect(st.data[backupKey(2)]).toBe(RAW);
    // המפתח הישן של השמירה לא משנה שם
    expect(Object.keys(st.data)).toContain(SAVE_KEY);
  });

  it('שמירה בגרסה החדשה וטעינה חוזרת יציבות; קוד גיבוי עובד', () => {
    const st = mem({ [SAVE_KEY]: RAW });
    const a = loadSave(st);
    storeSave(st, a);
    const b = loadSave(st);
    expect(b).toEqual(a);
    expect(importCode(exportCode(a))).toEqual(a);
    // שמירה שנכתבה בגרסה החדשה עדיין כוללת את כל השדות הישנים באותו מבנה
    const written = JSON.parse(st.data[SAVE_KEY]);
    for (const k of Object.keys(OLD)) expect(written).toHaveProperty(k);
    expect(written.stars.slice(0, 48)).toEqual(OLD.stars);
  });

  it('קוד גיבוי שנוצר בגרסה 1.0.5 מתקבל', () => {
    // אותו פורמט קוד בדיוק כמו בגרסה 1.0.5
    const bytes = new TextEncoder().encode(RAW);
    let bin = '';
    for (const x of bytes) bin += String.fromCharCode(x);
    const body = btoa(bin);
    let h = 2166136261;
    for (let i = 0; i < body.length; i++) {
      h ^= body.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    const s = importCode(`HK1.${(h >>> 0).toString(36)}.${body}`);
    expect(s).not.toBeNull();
    expect(s!.stars.slice(0, 48)).toEqual(OLD.stars);
    expect(s!.gold).toBe(OLD.gold);
  });

  it('כל התוכן שנפתח אחרי המערכה פתוח מיד', () => {
    const s = loadSave(mem({ [SAVE_KEY]: RAW }));
    expect(E.campaignDone(s)).toBe(true);
    expect(E.isLevelUnlocked(s, CAMPAIGN_END + 1)).toBe(true);
    expect(E.currentLevel(s)).toBe(CAMPAIGN_END + 1);
    expect(M.hardUnlocked(s)).toBe(true);
    expect(M.isHardLevelUnlocked(s, 1)).toBe(true);
    expect(M.challengeUnlocked(s)).toBe(true);
    // היחידות החדשות נפתחות בהתקדמות במדבר
    expect(E.isUnlocked(s, 'sniper')).toBe(false);
  });
});
