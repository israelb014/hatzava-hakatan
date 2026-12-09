// הקושי של התוכן הקיים לא משתנה: השוואה לנתונים ולתוצאות הקרבות של גרסה 1.0.5
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { levelDef, UNITS, ENEMIES, type UnitId, type EnemyId } from '../src/game/data';
import { BattleSim } from '../src/game/sim';
import { mulberry32 } from '../src/game/rng';

const SNAP = JSON.parse(readFileSync(new URL('./fixtures/balance-1.0.5.json', import.meta.url), 'utf8'));

describe('התוכן של 1.0.5 נשאר בדיוק אותו דבר', () => {
  it('48 השלבים: אותם אויבים, אותה כמות ואותה עוצמה', () => {
    for (let n = 1; n <= 48; n++) expect(JSON.parse(JSON.stringify(levelDef(n)))).toEqual(SNAP.levels[n - 1]);
  });
  it('7 היחידות ו-8 האויבים המקוריים: אותם נתונים ומחירים', () => {
    for (const id of Object.keys(SNAP.units) as UnitId[]) expect(UNITS[id]).toEqual(SNAP.units[id]);
    for (const id of Object.keys(SNAP.enemies) as EnemyId[]) expect(ENEMIES[id]).toEqual(SNAP.enemies[id]);
  });
  it('אותם קרבות בדיוק (סימולציה עם אותו זרע אקראי)', () => {
    const army = { giant: { lvl: 8, count: 4 }, spear: { lvl: 10, count: 8 }, sword: { lvl: 12, count: 10 }, samurai: { lvl: 6, count: 4 }, archer: { lvl: 12, count: 10 }, mage: { lvl: 8, count: 6 }, healer: { lvl: 6, count: 4 } };
    for (const b of SNAP.battles) {
      const n = b.n;
      const hero = { atk: 40 + n * 4, def: 8 + n, hp: 500 + n * 40, spd: 10 };
      const s = BattleSim.autoRun({ hero, army, skills: [3, 3, 3], potions: 3, level: levelDef(n), rng: mulberry32(n * 7) });
      expect({ n, state: s.state, time: Number(s.time.toFixed(2)), kills: s.kills, lost: s.lost }).toEqual(b);
    }
  });
});
