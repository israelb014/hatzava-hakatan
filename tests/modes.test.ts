import { describe, it, expect } from 'vitest';
import { newSave, type Save } from '../src/game/save';
import { LEVEL_COUNT, CAMPAIGN_END, UNIT_IDS, levelDef, UNIT_SLOTS } from '../src/game/data';
import * as E from '../src/game/economy';
import * as M from '../src/game/modes';
import { BattleSim } from '../src/game/sim';

const win = (o: Partial<E.BattleOutcome> = {}): E.BattleOutcome => ({ win: true, heroHpPct: 0.9, sent: { sword: 10 }, lost: {}, kills: 20, skillsUsed: 1, potionsUsed: 0, ...o });
const lose = (): E.BattleOutcome => ({ win: false, heroHpPct: 0, sent: { sword: 10 }, lost: { sword: 10 }, kills: 2, skillsUsed: 0, potionsUsed: 0 });

function finished(): Save {
  const s = newSave();
  for (let i = 0; i < CAMPAIGN_END; i++) s.stars[i] = 3;
  s.heroLvl = 30;
  s.units.sword.count = 20;
  return s;
}

describe('תוכן אחרי המערכה נפתח מיד', () => {
  it('מי שסיים את 48 השלבים: העולם החמישי, מצב קשה והאתגר היומי פתוחים', () => {
    const s = finished();
    expect(E.campaignDone(s)).toBe(true);
    expect(E.isLevelUnlocked(s, 49)).toBe(true);
    expect(E.isLevelUnlocked(s, 50)).toBe(false);
    expect(M.hardUnlocked(s)).toBe(true);
    expect(M.challengeUnlocked(s)).toBe(true);
    expect(E.currentLevel(s)).toBe(49);
  });
  it('מי שלא סיים: הכול נעול', () => {
    const s = newSave();
    expect(M.hardUnlocked(s)).toBe(false);
    expect(M.challengeUnlocked(s)).toBe(false);
    expect(E.isLevelUnlocked(s, 49)).toBe(false);
  });
});

describe('יחידות חדשות', () => {
  it('נפתחות לפי ניצחון בשלבי המדבר', () => {
    const s = finished();
    expect(E.isUnlocked(s, 'sniper')).toBe(false);
    s.stars[50] = 1;
    expect(E.isUnlocked(s, 'sniper')).toBe(true);
    expect(E.isUnlocked(s, 'guardian')).toBe(false);
    s.stars[54] = 2;
    s.stars[58] = 1;
    expect(E.isUnlocked(s, 'guardian')).toBe(true);
    expect(E.isUnlocked(s, 'drummer')).toBe(true);
    expect(UNIT_SLOTS.sniper + UNIT_SLOTS.guardian + UNIT_SLOTS.drummer).toBe(5);
  });
});

describe('מצב קשה', () => {
  it('ההתקדמות נשמרת בנפרד ולעולם לא משנה את המצב הרגיל', () => {
    const s = finished();
    s.stars[0] = 1;
    const before = [...s.stars];
    M.applyHardBattle(s, 1, win(), E.mulberry32(1));
    expect(s.hard.stars[0]).toBe(3);
    expect(s.stars).toEqual(before);
    M.applyHardBattle(s, 1, win({ heroHpPct: 0.2 }), E.mulberry32(2));
    expect(s.hard.stars[0]).toBe(3);
    M.applyHardBattle(s, 2, lose(), E.mulberry32(3));
    expect(s.hard.stars[1]).toBe(0);
    expect(s.stars).toEqual(before);
  });
  it('שלב קשה נפתח לפי הסדר, ורק אחרי ניצחון באותו שלב במצב רגיל', () => {
    const s = finished();
    expect(M.isHardLevelUnlocked(s, 1)).toBe(true);
    expect(M.isHardLevelUnlocked(s, 2)).toBe(false);
    s.hard.stars[0] = 1;
    expect(M.isHardLevelUnlocked(s, 2)).toBe(true);
    for (let i = 0; i < 48; i++) s.hard.stars[i] = 1;
    expect(M.isHardLevelUnlocked(s, 49)).toBe(false); // שלב 49 רגיל עוד לא נוצח
    s.stars[48] = 2;
    expect(M.isHardLevelUnlocked(s, 49)).toBe(true);
    s.hard.stars[48] = 1;
    expect(M.isHardLevelUnlocked(s, 50)).toBe(false); // שלב 50 רגיל עוד לא נוצח
  });
  it('האויבים חזקים יותר מאשר במצב רגיל בכל שלב', () => {
    for (let n = 1; n <= LEVEL_COUNT; n++) {
      const a = levelDef(n);
      const b = M.hardLevelDef(n);
      expect(b.mult).toBeGreaterThan(a.mult);
      expect(b.atkMult).toBeGreaterThan(a.atkMult);
      const count = (d: typeof a) => d.waves.flat().reduce((x, g) => x + g.count, 0);
      expect(count(b)).toBeGreaterThanOrEqual(count(a));
    }
  });
});

describe('אתגר יומי', () => {
  it('נקבע לפי התאריך בלבד: זהה לכל השחקנים באותו יום', () => {
    const a = M.dailyChallenge('2026-12-9', 40);
    const b = M.dailyChallenge('2026-12-9', 40);
    expect(b).toEqual(a);
    const c = M.dailyChallenge('2026-12-9', 12);
    expect(c.modifier).toBe(a.modifier);
    expect(c.region).toBe(a.region);
    expect(c.name).toBe(a.name);
    const mods = new Set(Array.from({ length: 60 }, (_, i) => M.dailyChallenge(`2027-1-${i + 1}`, 30).modifier));
    expect(mods.size).toBeGreaterThanOrEqual(4);
  });
  it('צבא מוגבל: לכל היותר 15 מקומות, לפי סדר המערך', () => {
    const s = finished();
    s.units.giant.count = 3;
    s.units.archer.count = 10;
    const army = M.challengeArmy(s, 'limited');
    const slots = UNIT_IDS.reduce((a, id) => a + (army[id]?.count ?? 0) * UNIT_SLOTS[id], 0);
    expect(slots).toBeLessThanOrEqual(M.LIMITED_SLOTS);
    expect(army.giant?.count).toBe(3);
    expect(M.challengeArmy(s, 'fast').archer?.count).toBe(10);
  });
  it('פרס פעם אחת ביום, רצף ימים, וכל החיילים חוזרים', () => {
    const s = finished();
    const d1 = new Date(2026, 11, 9, 10);
    const c = M.dailyChallenge('2026-12-9', 48);
    const g0 = s.gold;
    const r1 = M.applyChallenge(s, c, win({ lost: { sword: 5 } }), 95, d1);
    expect(r1.rewards.gold).toBeGreaterThan(0);
    expect(s.gold).toBe(g0 + r1.rewards.gold);
    expect(s.units.sword.count).toBe(20);
    expect(s.challenge.streak).toBe(1);
    const r2 = M.applyChallenge(s, c, win(), 80, d1);
    expect(r2.rewards.gold).toBe(0);
    expect(s.challenge.dayTime).toBe(80);
    expect(s.challenge.total).toBe(1);
    // היום הבא ממשיך את הרצף
    const d2 = new Date(2026, 11, 10, 9);
    M.applyChallenge(s, M.dailyChallenge('2026-12-10', 48), win(), 100, d2);
    expect(s.challenge.streak).toBe(2);
    expect(M.currentStreak(s, d2)).toBe(2);
    // יום שפוספס מאפס את הרצף
    expect(M.currentStreak(s, new Date(2026, 11, 13))).toBe(0);
    M.applyChallenge(s, M.dailyChallenge('2026-12-13', 48), win(), 100, new Date(2026, 11, 13));
    expect(s.challenge.streak).toBe(1);
    expect(s.challenge.bestStreak).toBe(2);
    expect(s.stars.slice(0, 48).every((x) => x === 3)).toBe(true);
  });
  it('קרב שהתחיל לפני חצות ונגמר אחריה נזקף ליום של האתגר', () => {
    const s = finished();
    M.applyChallenge(s, M.dailyChallenge('2026-12-8', 48), win(), 60, new Date(2026, 11, 8, 20));
    // האתגר של 9 בדצמבר הסתיים ב-00:01 של 10 בדצמבר
    M.applyChallenge(s, M.dailyChallenge('2026-12-9', 48), win(), 60, new Date(2026, 11, 10, 0, 1));
    expect(s.challenge.lastDone).toBe('2026-12-9');
    expect(s.challenge.streak).toBe(2);
    // הפרס של 10 בדצמבר עדיין זמין
    const r = M.applyChallenge(s, M.dailyChallenge('2026-12-10', 48), win(), 60, new Date(2026, 11, 10, 9));
    expect(r.rewards.gold).toBeGreaterThan(0);
    expect(s.challenge.streak).toBe(3);
  });
  it('זהב כפול בשינוי "זהב כפול"', () => {
    const base = M.dailyChallenge('2026-12-9', 40);
    const rich = { ...base, modifier: 'rich' as const };
    const plain = { ...base, modifier: 'fast' as const };
    expect(M.challengeRewards(rich, 1).gold).toBe(M.challengeRewards(plain, 1).gold * 2);
  });
});

describe('בדיקת שפיות: כל שלב נטען ואפשר לנצח בו', () => {
  // צבא חזק מאוד, כדי לבדוק שכל שלב תקין (לא את האיזון)
  const army = { guardian: { lvl: 30, count: 8 }, giant: { lvl: 30, count: 6 }, spear: { lvl: 30, count: 12 }, sword: { lvl: 30, count: 14 }, samurai: { lvl: 30, count: 6 }, archer: { lvl: 30, count: 14 }, sniper: { lvl: 30, count: 6 }, mage: { lvl: 30, count: 10 }, drummer: { lvl: 30, count: 4 }, healer: { lvl: 30, count: 6 } };
  const hero = { atk: 400, def: 80, hp: 9000, spd: 14 };
  const run = (level: ReturnType<typeof levelDef>, seed: number) => BattleSim.autoRun({ level, hero, army, skills: [10, 10, 10], potions: 3, rng: E.mulberry32(seed) }, 900);
  it('כל 63 השלבים הרגילים', () => {
    for (let n = 1; n <= LEVEL_COUNT; n++) {
      const sim = run(levelDef(n), n);
      expect(sim.state, `level ${n}`).toBe('win');
      expect(sim.kills).toBe(sim.enemiesTotal() + sim.extra);
    }
  });
  it('כל 63 השלבים במצב קשה', () => {
    for (let n = 1; n <= LEVEL_COUNT; n++) expect(run(M.hardLevelDef(n), 100 + n).state, `hard ${n}`).toBe('win');
  });
  it('אתגרים יומיים של 40 ימים, כל השינויים', () => {
    for (let i = 0; i < 40; i++) {
      const c = M.dailyChallenge(`2027-${1 + (i % 12)}-${1 + i}`, 1 + ((i * 7) % 63));
      expect(run(c.level, 500 + i).state, `daily ${c.day} ${c.modifier}`).toBe('win');
    }
  });
});
