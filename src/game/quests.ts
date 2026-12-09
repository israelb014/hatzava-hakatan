// משימות יומיות והישגים
import { type UnitId, CAMPAIGN_END } from './data';
import type { Save } from './save';
import { mulberry32 } from './rng';

export function track(s: Save, stat: string, amount: number): void {
  if (!amount) return;
  s.stats[stat] = (s.stats[stat] ?? 0) + amount;
  s.daily.counters[stat] = (s.daily.counters[stat] ?? 0) + amount;
}

export interface DailyDef {
  id: string;
  text: string;
  stat: string;
  target: number;
  gold: number;
  gems: number;
  icon: string;
}

export const DAILY_POOL: DailyDef[] = [
  { id: 'wins3', text: 'השלם 3 קרבות', stat: 'battles', target: 3, gold: 220, gems: 5, icon: 'ic_swords' },
  { id: 'kills50', text: 'הבס 50 שדים', stat: 'kills', target: 50, gold: 200, gems: 5, icon: 'ic_skull' },
  { id: 'recruit10', text: 'גייס 10 חיילים', stat: 'recruits', target: 10, gold: 180, gems: 4, icon: 'ic_helmet' },
  { id: 'upgrade2', text: 'שדרג יחידות פעמיים', stat: 'upgrades', target: 2, gold: 240, gems: 5, icon: 'ic_up' },
  { id: 'star3', text: 'נצח קרב ב-3 כוכבים', stat: 'stars3', target: 1, gold: 200, gems: 6, icon: 'ic_star' },
  { id: 'skills8', text: 'השתמש ב-8 כישורים', stat: 'skills', target: 8, gold: 160, gems: 4, icon: 'ic_skill0' },
  { id: 'gold600', text: 'אסוף 600 זהב', stat: 'goldEarned', target: 600, gold: 150, gems: 5, icon: 'ic_chest' },
  { id: 'kills120', text: 'הבס 120 שדים', stat: 'kills', target: 120, gold: 320, gems: 8, icon: 'ic_skull' },
  { id: 'wins5', text: 'נצח ב-5 קרבות', stat: 'wins', target: 5, gold: 350, gems: 8, icon: 'ic_swords' },
  { id: 'potion2', text: 'שתה 2 שיקויים', stat: 'potions', target: 2, gold: 140, gems: 4, icon: 'ic_potion' },
];

export function dayKey(d: Date): string {
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

function hashStr(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** מאפס את המשימות היומיות בחצות (זמן מקומי). מחזיר true אם התחלף יום */
export function ensureDaily(s: Save, now: Date = new Date()): boolean {
  const key = dayKey(now);
  if (s.daily.day === key && s.daily.quests.length === 5) return false;
  const rng = mulberry32(hashStr(key));
  const pool = [...DAILY_POOL];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const picked: DailyDef[] = [];
  for (const q of pool) {
    if (picked.length >= 5) break;
    if (picked.some((p) => p.stat === q.stat)) continue;
    picked.push(q);
  }
  s.daily = { day: key, quests: picked.map((q) => ({ id: q.id, claimed: false })), counters: {} };
  return true;
}

export interface QuestView {
  id: string;
  text: string;
  icon: string;
  progress: number;
  target: number;
  gold: number;
  gems: number;
  done: boolean;
  claimed: boolean;
}

export function dailyView(s: Save): QuestView[] {
  return s.daily.quests.map((q) => {
    const d = DAILY_POOL.find((p) => p.id === q.id)!;
    const progress = Math.min(d.target, s.daily.counters[d.stat] ?? 0);
    return { id: d.id, text: d.text, icon: d.icon, progress, target: d.target, gold: d.gold, gems: d.gems, done: progress >= d.target, claimed: q.claimed };
  });
}

export function claimDaily(s: Save, id: string): boolean {
  const q = s.daily.quests.find((x) => x.id === id);
  const v = dailyView(s).find((x) => x.id === id);
  if (!q || !v || q.claimed || !v.done) return false;
  q.claimed = true;
  s.gold += v.gold;
  s.gems += v.gems;
  return true;
}

export interface AchDef {
  id: string;
  text: (n: number) => string;
  tiers: number[];
  value: (s: Save) => number;
  icon: string;
}

const fmt = (n: number) => n.toLocaleString('en-US');

export const ACHIEVEMENTS: AchDef[] = [
  { id: 'kills', text: (n) => `הבס ${fmt(n)} שדים`, tiers: [100, 500, 2000, 6000, 15000], value: (s) => s.stats.kills ?? 0, icon: 'ic_skull' },
  { id: 'levels', text: (n) => `השלם ${n} שלבים`, tiers: [5, 12, 24, 36, 48, 63], value: (s) => s.stars.filter((x) => x > 0).length, icon: 'ic_flag' },
  { id: 'stars', text: (n) => `אסוף ${n} כוכבים`, tiers: [15, 40, 80, 120, 144, 189], value: (s) => s.stars.reduce((a, b) => a + b, 0), icon: 'ic_star' },
  {
    id: 'boss',
    text: (n) => (n === 1 ? 'הבס בוס אחד' : `הבס ${n} בוסים`),
    tiers: [1, 2, 3, 4, 5],
    value: (s) => [12, 24, 36, 48, 63].filter((n) => s.stars[n - 1] > 0).length,
    icon: 'ic_boss',
  },
  { id: 'hero', text: (n) => `הגע לרמת גיבור ${n}`, tiers: [5, 10, 20, 30, 40, 50], value: (s) => s.heroLvl, icon: 'ic_crown' },
  { id: 'recruit', text: (n) => `גייס ${fmt(n)} חיילים`, tiers: [25, 100, 300, 800], value: (s) => s.stats.recruits ?? 0, icon: 'ic_helmet' },
  { id: 'upgrade', text: (n) => `בצע ${n} שדרוגים`, tiers: [10, 40, 100, 180], value: (s) => s.stats.upgrades ?? 0, icon: 'ic_up' },
  { id: 'gold', text: (n) => `אסוף ${fmt(n)} זהב`, tiers: [2000, 10000, 50000, 200000], value: (s) => s.stats.goldEarned ?? 0, icon: 'ic_chest' },
  // הישגים לתוכן החדש
  { id: 'desert', text: (n) => `השלם ${n} שלבים במדבר הסופות`, tiers: [3, 8, 15], value: (s) => s.stars.slice(CAMPAIGN_END).filter((x) => x > 0).length, icon: 'ic_sun' },
  { id: 'hard', text: (n) => `אסוף ${n} כוכבים במצב קשה`, tiers: [10, 40, 90, 150, 189], value: (s) => s.hard.stars.reduce((a, b) => a + b, 0), icon: 'ic_hard' },
  { id: 'hardboss', text: (n) => (n === 1 ? 'הבס בוס במצב קשה' : `הבס ${n} בוסים במצב קשה`), tiers: [1, 3, 5], value: (s) => [12, 24, 36, 48, 63].filter((n) => s.hard.stars[n - 1] > 0).length, icon: 'ic_boss' },
  { id: 'dailies', text: (n) => `השלם ${n} אתגרים יומיים`, tiers: [1, 7, 20, 50], value: (s) => s.challenge.total, icon: 'ic_calendar' },
  { id: 'streak', text: (n) => `רצף של ${n} אתגרים יומיים`, tiers: [3, 7, 14, 30], value: (s) => s.challenge.bestStreak, icon: 'ic_flame' },
  { id: 'newunits', text: (n) => (n === 1 ? 'גייס יחידה חדשה מהמדבר' : `גייס ${n} סוגי יחידות מהמדבר`), tiers: [1, 3], value: (s) => (['sniper', 'guardian', 'drummer'] as UnitId[]).filter((id) => s.units[id].count + s.reserve[id] > 0).length, icon: 'ic_helmet' },
];

export function achReward(tier: number): { gold: number; gems: number } {
  return { gold: 250 * (tier + 1), gems: 6 + 4 * tier };
}

export function achView(s: Save): (QuestView & { complete: boolean })[] {
  return ACHIEVEMENTS.map((a) => {
    const tier = Math.min(s.ach[a.id] ?? 0, a.tiers.length);
    const complete = tier >= a.tiers.length;
    const t = complete ? a.tiers.length - 1 : tier;
    const target = a.tiers[t];
    const progress = Math.min(target, a.value(s));
    const r = achReward(t);
    return { id: a.id, text: a.text(target), icon: a.icon, progress, target, gold: r.gold, gems: r.gems, done: progress >= target, claimed: complete, complete };
  });
}

export function claimAch(s: Save, id: string): boolean {
  const v = achView(s).find((x) => x.id === id);
  if (!v || v.complete || !v.done) return false;
  s.ach[id] = (s.ach[id] ?? 0) + 1;
  s.gold += v.gold;
  s.gems += v.gems;
  return true;
}

export function claimableCount(s: Save): number {
  return dailyView(s).filter((q) => q.done && !q.claimed).length + achView(s).filter((q) => q.done && !q.complete).length;
}
