// מצבי משחק חדשים: מצב קשה ואתגר יומי. לוגיקה טהורה, נבדקת בבדיקות אוטומטיות.
// שני המצבים שומרים את ההתקדמות שלהם בשדות נפרדים (hard, challenge) ולעולם לא נוגעים ב-stars.
import { type EnemyId, type LevelDef, type UnitId, type WaveGroup, LEVEL_COUNT, REGIONS, FORMATION_ORDER, UNIT_SLOTS, levelDef, enemyHpMult, enemyAtkMult } from './data';
import {
  type BattleOutcome,
  type BattleSummary,
  type Rewards,
  type Rng,
  campaignDone,
  dayKey,
  grantRewards,
  highestCleared,
  levelRewards,
  makeItem,
  mulberry32,
  rollRarity,
  settleArmy,
  track,
} from './economy';
import { type Save } from './save';
import { SLOTS } from './data';

// ---------------- מצב קשה ----------------
/** האויבים במצב קשה: יותר חיים, יותר נזק ומעט יותר אויבים */
export const HARD = { hp: 1.6, atk: 1.35, count: 1.1, gold: 1.3 };

export function hardUnlocked(s: Save): boolean {
  return campaignDone(s);
}

/** שלב קשה נפתח אחרי השלב הקשה הקודם, ורק אם השלב הרגיל כבר נוצח */
export function isHardLevelUnlocked(s: Save, n: number): boolean {
  if (!hardUnlocked(s) || n < 1 || n > LEVEL_COUNT) return false;
  if (s.stars[n - 1] <= 0) return false;
  return n === 1 || s.hard.stars[n - 2] > 0;
}

export function currentHardLevel(s: Save): number {
  for (let n = 1; n <= LEVEL_COUNT; n++) if (s.hard.stars[n - 1] === 0) return n;
  return LEVEL_COUNT;
}

/**
 * עוצמת האויבים בשלב קשה: אותו מבנה של השלב, אבל העוצמה לפחות כמו בשלב 21 בערך,
 * כדי שגם השלבים הראשונים יהיו אתגר אמיתי למי שסיים את המערכה.
 */
export function hardPowerLevel(n: number): number {
  return Math.round(Math.max(n, 20 + n * 0.6));
}

export function hardLevelDef(n: number): LevelDef {
  const d = levelDef(n);
  const p = hardPowerLevel(n);
  const waves = d.waves.map((w) => w.map((g) => (g.count > 1 && !isBoss(g.kind) ? { ...g, count: Math.round(g.count * HARD.count) } : { ...g })));
  // שלושת השלבים הראשונים במצב רגיל קלים במיוחד - במצב קשה לא
  return { ...d, waves, mult: enemyHpMult(p) * HARD.hp, atkMult: enemyAtkMult(p) * HARD.atk };
}

function isBoss(k: EnemyId): boolean {
  return k === 'impking' || k === 'spirit' || k === 'icegiant' || k === 'lord' || k === 'sultan';
}

export function hardRewards(n: number, stars: number, prevStars: number): Rewards {
  const r = levelRewards(hardPowerLevel(n), stars, prevStars);
  let gems = 0;
  if (prevStars === 0) gems += isBoss(levelDef(n).boss ?? 'imp') ? 15 : 2;
  gems += Math.max(0, stars - prevStars);
  return { gold: Math.round(r.gold * HARD.gold), gems, xp: r.xp };
}

export function applyHardBattle(s: Save, n: number, o: BattleOutcome, rng: Rng = Math.random): BattleSummary {
  const { stars, fallen, returned } = settleArmy(s, o);
  if (!o.win) return { win: false, stars: 0, rewards: { gold: 0, gems: 0, xp: 0 }, item: null, levelUps: 0, returned, fallen, firstClear: false };
  const prev = s.hard.stars[n - 1];
  const rewards = hardRewards(n, stars, prev);
  s.hard.stars[n - 1] = Math.max(prev, stars);
  const levelUps = grantRewards(s, rewards);
  // במצב קשה הסיכוי לפריט גבוה יותר והפריטים נדירים יותר
  const boss = !!levelDef(n).boss;
  let item = null;
  if (boss || rng() < (stars >= 3 ? 0.5 : 0.34)) {
    const rarity = Math.min(4, rollRarity(n, boss ? 2 : 1, rng) + (rng() < 0.25 ? 1 : 0));
    item = makeItem(s.nextItemId++, SLOTS[Math.floor(rng() * SLOTS.length) % SLOTS.length], rarity, Math.min(LEVEL_COUNT + 6, n + 4));
    s.inv.push(item);
  }
  track(s, 'hardWins', 1);
  return { win: true, stars, rewards, item, levelUps, returned, fallen, firstClear: prev === 0 };
}

// ---------------- אתגר יומי ----------------
export type Modifier = 'fast' | 'rich' | 'limited' | 'swarm' | 'brutes';

export const MODIFIERS: Record<Modifier, { name: string; desc: string; icon: string }> = {
  fast: { name: 'אויבים מהירים', desc: 'האויבים זזים ותוקפים מהר יותר', icon: 'ic_speed' },
  rich: { name: 'זהב כפול', desc: 'פרס הזהב כפול היום', icon: 'coin' },
  limited: { name: 'צבא מוגבל', desc: 'רק 15 מקומות בצבא נכנסים לקרב', icon: 'ic_slot' },
  swarm: { name: 'נחיל', desc: 'הרבה יותר אויבים, אבל חלשים יותר', icon: 'ic_skull' },
  brutes: { name: 'כוח גס', desc: 'יותר שדים מקורננים וגולמים', icon: 'ic_boss' },
};
export const MODIFIER_IDS: Modifier[] = ['fast', 'rich', 'limited', 'swarm', 'brutes'];
export const LIMITED_SLOTS = 15;

export function challengeUnlocked(s: Save): boolean {
  return campaignDone(s);
}

function hashStr(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export interface Challenge {
  day: string;
  modifier: Modifier;
  region: number;
  name: string;
  /** השלב שלפיו נקבעת עוצמת האויבים (ההתקדמות של השחקן) */
  base: number;
  level: LevelDef;
}

const CH_NAMES = ['מבחן האומץ', 'משמר הלילה', 'קרב השחר', 'מצור הצהריים', 'המארב', 'שער הסערה', 'מסע הכוכבים'];

/**
 * האתגר היומי נקבע רק לפי התאריך: אותו אזור, אותו שינוי ואותו הרכב אויבים לכל השחקנים, גם בלי אינטרנט.
 * עוצמת האויבים מותאמת להתקדמות של השחקן, כדי שהאתגר יתאים לכל אחד.
 */
export function dailyChallenge(day: string, progress: number): Challenge {
  const rng = mulberry32(hashStr('daily:' + day));
  const modifier = MODIFIER_IDS[Math.floor(rng() * MODIFIER_IDS.length) % MODIFIER_IDS.length];
  const region = Math.floor(rng() * REGIONS.length) % REGIONS.length;
  const name = CH_NAMES[Math.floor(rng() * CH_NAMES.length) % CH_NAMES.length];
  // יחסי ההרכב נקבעים לפי התאריך
  const mix = { imp: 0.5 + rng(), skel: 0.6 + rng(), darcher: 0.3 + rng() * 0.6, brute: 0.12 + rng() * 0.14, scorp: region === 4 ? 0.6 + rng() : 0, shaman: region === 4 ? 0.15 : 0 };
  if (modifier === 'brutes') mix.brute *= 2;
  const base = Math.max(4, Math.min(LEVEL_COUNT, progress));
  let total = Math.round((10 + base * 0.95) * 1.05);
  let hp = enemyHpMult(base);
  if (modifier === 'swarm') {
    total = Math.round(total * 1.6);
    hp *= 0.58;
  }
  const waves: WaveGroup[][] = [];
  const shares = [0.3, 0.32, 0.38];
  const sum = mix.imp + mix.skel + mix.darcher + mix.brute * 2 + mix.scorp + mix.shaman;
  for (let w = 0; w < 3; w++) {
    const cnt = Math.max(4, Math.round(total * shares[w]));
    const g: WaveGroup[] = [];
    const take = (kind: EnemyId, k: number) => {
      const c = Math.round((cnt * k) / sum);
      if (c > 0) g.push({ kind, count: c });
    };
    take('imp', mix.imp);
    take('skel', mix.skel);
    take('darcher', mix.darcher);
    take('scorp', mix.scorp);
    take('shaman', mix.shaman);
    const brutes = Math.max(w === 2 ? 1 : 0, Math.round((cnt * mix.brute) / sum));
    if (brutes > 0) g.push({ kind: region === 4 && w === 2 ? 'golem' : 'brute', count: brutes });
    waves.push(g);
  }
  const level: LevelDef = {
    n: base,
    region,
    name: `אתגר יומי: ${name}`,
    boss: null,
    waves,
    mult: hp,
    atkMult: enemyAtkMult(base),
    speedMult: modifier === 'fast' ? 1.35 : 1,
  };
  return { day, modifier, region, name, base, level };
}

export function todayChallenge(s: Save, now: Date = new Date()): Challenge {
  return dailyChallenge(dayKey(now), highestCleared(s));
}

/** הצבא שנכנס לאתגר: בשינוי "צבא מוגבל" רק 15 המקומות הראשונים לפי סדר המערך */
export function challengeArmy(s: Save, modifier: Modifier): Partial<Record<UnitId, { lvl: number; count: number }>> {
  const out: Partial<Record<UnitId, { lvl: number; count: number }>> = {};
  let free = modifier === 'limited' ? LIMITED_SLOTS : Infinity;
  for (const id of FORMATION_ORDER) {
    const u = s.units[id];
    if (u.count <= 0) continue;
    const n = Math.min(u.count, Math.floor(free / UNIT_SLOTS[id]));
    if (n <= 0) continue;
    out[id] = { lvl: u.lvl, count: n };
    free -= n * UNIT_SLOTS[id];
  }
  return out;
}

export function challengeRewards(c: Challenge, streak: number): Rewards {
  const gold = Math.round((100 + 30 * c.base) * (c.modifier === 'rich' ? 2 : 1));
  return { gold, gems: 3 + Math.min(7, streak), xp: Math.round(20 + 6 * c.base) };
}

function prevDay(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return dayKey(new Date(y, m - 1, d - 1, 12));
}

/** הרצף כפי שמוצג היום: אם פספסו יום, הרצף התאפס */
export function currentStreak(s: Save, now: Date = new Date()): number {
  const today = dayKey(now);
  const c = s.challenge;
  if (c.lastDone === today || c.lastDone === prevDay(today)) return c.streak;
  return 0;
}

export interface ChallengeSummary extends BattleSummary {
  streak: number;
  newBest: boolean;
}

/**
 * תוצאת אתגר יומי. כל החיילים שנפלו חוזרים (זה אתגר, לא מערכה).
 * הפרס ניתן פעם אחת ביום; אפשר לשחק שוב כדי לשפר את התוצאה.
 */
export function applyChallenge(s: Save, c: Challenge, o: BattleOutcome, time: number, now: Date = new Date()): ChallengeSummary {
  const { stars, fallen, returned } = settleArmy(s, o, true);
  // היום של האתגר עצמו קובע (גם אם הקרב הסתיים אחרי חצות)
  const today = c.day || dayKey(now);
  const ch = s.challenge;
  if (ch.day !== today) {
    ch.day = today;
    ch.dayStars = 0;
    ch.dayTime = 0;
    ch.rewarded = false;
  }
  if (!o.win) return { win: false, stars: 0, rewards: { gold: 0, gems: 0, xp: 0 }, item: null, levelUps: 0, returned, fallen, firstClear: false, streak: currentStreak(s, now), newBest: false };
  const t = Math.max(1, Math.round(time));
  const newBest = stars > ch.bestStars || (stars === ch.bestStars && (ch.bestTime === 0 || t < ch.bestTime));
  if (newBest) {
    ch.bestStars = stars;
    ch.bestTime = t;
  }
  if (stars > ch.dayStars || (stars === ch.dayStars && (ch.dayTime === 0 || t < ch.dayTime))) {
    ch.dayStars = stars;
    ch.dayTime = t;
  }
  let rewards: Rewards = { gold: 0, gems: 0, xp: 0 };
  let levelUps = 0;
  const first = !ch.rewarded;
  if (first) {
    ch.streak = ch.lastDone === prevDay(today) ? ch.streak + 1 : ch.lastDone === today ? ch.streak : 1;
    ch.bestStreak = Math.max(ch.bestStreak, ch.streak);
    ch.lastDone = today;
    ch.total++;
    ch.rewarded = true;
    rewards = challengeRewards(c, ch.streak);
    levelUps = grantRewards(s, rewards);
  }
  return { win: true, stars, rewards, item: null, levelUps, returned, fallen, firstClear: first, streak: ch.streak, newBest };
}
