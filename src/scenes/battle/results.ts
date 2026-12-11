// מסך סיום הקרב: ניצחון / הפסד, לכל מצבי המשחק (רגיל, קשה, אתגר יומי)
import Phaser from 'phaser';
import { G, V, W, H, go, fmt } from '../../core';
import { img } from '../../art/svg';
import { button, txt, C, nine } from '../../ui/widgets';
import { RARITY_COLORS, RARITY_NAMES, LEVEL_COUNT, CAMPAIGN_END, UNITS, type UnitId } from '../../game/data';
import { itemName } from '../../game/data';
import type { BattleSummary } from '../../game/economy';
import { MODIFIERS, type ChallengeSummary, type Modifier } from '../../game/modes';
import { audio } from '../../audio';
import { itemIcon } from '../Hero';

export type BattleMode = 'normal' | 'hard' | 'daily';

export interface ResultInfo {
  mode: BattleMode;
  level: number;
  levelName: string;
  sum: BattleSummary | ChallengeSummary;
  /** יחידות שנפתחו בעקבות הקרב */
  newUnits: UnitId[];
  retreated: boolean;
  modifier?: Modifier;
  time?: number;
  /** יום האתגר היומי */
  day?: string;
}

export interface FxSpawner {
  (key: string, x: number, y: number, o: { life: number; s0?: number; s1?: number; vx?: number; vy?: number; g?: number; spin?: number; tint?: number; screen?: boolean }): void;
}

export function fallenText(fallen: number, back: number, many: string, one: string): string {
  const a = fallen === 1 ? 'נפל חייל אחד' : `נפלו ${fallen} חיילים`;
  if (back <= 0) return a;
  if (back >= fallen && fallen > 0) return `${a} · כולם חזרו`;
  return `${a} · ${back === 1 ? `אחד ${one}` : `${back} ${many}`}`;
}

const mmss = (t: number) => `${Math.floor(t / 60)}:${String(Math.round(t % 60)).padStart(2, '0')}`;

export function showResult(scene: Phaser.Scene, r: ResultInfo, spawnFx: FxSpawner) {
  const s = G.save;
  const sum = r.sum;
  const win = sum.win;
  audio.play(win ? 'victory' : 'defeat');
  audio.setMode('camp');
  const layer = scene.add.container(0, 0).setDepth(1000);
  layer.add(scene.add.rectangle(W / 2, H / 2, W * 3, H * 2, 0x120a05, 0.6).setInteractive());
  const c = scene.add.container(W / 2, 0);
  layer.add(c);
  const ban = scene.add.container(0, 70);
  ban.add(nine(scene, 0, 4, 'banner', 440, 104, 90, 0, 0));
  ban.add(txt(scene, 0, -10, win ? 'ניצחון!' : 'הפסד', 54, win ? C.ink : '#8a1c1c', { weight: '900' }));
  c.add(ban);
  ban.setScale(0.3);
  scene.tweens.add({ targets: ban, scale: 1, duration: 350, ease: 'Back.Out' });
  const sub = r.mode === 'daily' ? r.levelName : `${r.mode === 'hard' ? 'מצב קשה · ' : ''}שלב ${r.level} · ${r.levelName}`;
  c.add(txt(scene, 0, 138, sub, 24, r.mode === 'hard' ? '#ffb08a' : C.cream, { weight: '900' }));
  const again = () => go(scene, 'Battle', { level: r.level, mode: r.mode, day: r.day });
  if (!win) {
    c.add(nine(scene, 0, 330, 'panel_parch', 620, 250, 22));
    c.add(txt(scene, 0, 240, r.retreated ? 'נסוגת מהקרב' : 'הגיבור נפל בקרב', 30, C.ink, { weight: '900' }));
    const tips = r.mode === 'daily' ? ['במצב הזה כל החיילים חוזרים', 'נסה הרכב צבא אחר', 'השתמש בכישורים בזמן הנכון'] : ['שדרג את הצבא או את הציוד', 'גייס חיילים נוספים למילוי הצבא', 'חזור לשלבים קודמים כדי לאסוף זהב'];
    tips.forEach((t, i) => {
      c.add(img(scene, 250, 292 + i * 42, 'ic_up', 0.5));
      c.add(txt(scene, 222, 292 + i * 42, t, 23, C.brown, { ox: 1, weight: '700' }));
    });
    if (sum.fallen > 0 && r.mode !== 'daily') c.add(txt(scene, 0, 428, fallenText(sum.fallen, sum.returned, 'נסוגו למחנה', 'נסוג למחנה'), 20, '#8a1c1c', { weight: '900' }));
    c.add(button(scene, 150, 560, 264, 80, 'נסה שוב', 'orange', again, { size: 36 }));
    c.add(button(scene, -150, 560, 264, 80, 'למחנה', 'brown', () => go(scene, 'Home'), { size: 36 }));
    return;
  }
  for (let i = 0; i < 3; i++) {
    const on = i < sum.stars;
    const star = img(scene, (i - 1) * 118, 226 - (i === 1 ? 22 : 0), on ? 'star' : 'star_empty', i === 1 ? 2.5 : 2.05);
    const sc = star.scale;
    c.add(star);
    star.setScale(0);
    scene.tweens.add({
      targets: star,
      scale: sc,
      delay: 350 + i * 280,
      duration: 320,
      ease: 'Back.Out',
      onStart: () => {
        if (!on) return;
        audio.play('star');
        for (let k = 0; k < 8; k++) spawnFx('spark', W / 2 + (i - 1) * 118, 226, { life: 0.5, s0: 0.5, s1: 1, vx: Math.cos(k * 0.8) * 160, vy: Math.sin(k * 0.8) * 160, screen: true });
      },
    });
  }
  // קונפטי
  const cols = [0xffd23e, 0xff6a55, 0x7fd4ff, 0x8ff06a, 0xff8fd0];
  for (let i = 0; i < 70; i++) spawnFx('confetti', Math.random() * V.w - V.ex, -20 - Math.random() * 200, { life: 2.6 + Math.random(), vy: 140 + Math.random() * 140, vx: (Math.random() - 0.5) * 80, s0: 1.4, s1: 1.4, spin: (Math.random() - 0.5) * 16, tint: cols[i % 5], screen: true });

  const gotRewards = sum.rewards.gold > 0 || sum.rewards.gems > 0 || sum.rewards.xp > 0;
  const lines: string[] = [];
  if (gotRewards) {
    c.add(txt(scene, 0, 322, 'פרסים', 30, C.gold, { weight: '900', sw: 6 }));
    const tiles: { icon?: string; label: string; color: string; item?: boolean }[] = [
      { icon: 'coin', label: fmt(sum.rewards.gold), color: C.gold },
      { icon: 'ic_xp', label: fmt(sum.rewards.xp), color: C.cream },
    ];
    if (sum.rewards.gems > 0) tiles.splice(1, 0, { icon: 'gem', label: String(sum.rewards.gems), color: C.blue });
    if (sum.item) tiles.push({ label: RARITY_NAMES[sum.item.rarity], color: '#' + RARITY_COLORS[sum.item.rarity].toString(16).padStart(6, '0'), item: true });
    const tw = 104;
    const total = tiles.length * tw + 24;
    c.add(nine(scene, 0, 406, 'panel_wood', total + 16, 124, 24));
    // תיבת אוצר: מופיעה סגורה, רועדת, ונפתחת עם מטבעות שעפים ממנה
    const cx = -(total / 2 + 86);
    const glow = img(scene, cx, 400, 'glow', 3.6).setTint(0xffd23e).setAlpha(0);
    const chest = scene.add.image(cx, 406, 'icon_chest_closed').setScale(0);
    c.add([glow, chest]);
    scene.tweens.add({ targets: chest, scale: 1.55, delay: 750, duration: 300, ease: 'Back.Out' });
    scene.tweens.add({ targets: chest, angle: { from: -9, to: 9 }, delay: 1080, duration: 70, yoyo: true, repeat: 3, ease: 'Sine.InOut', onComplete: () => {
      chest.setAngle(0).setTexture('icon_chest_open').setScale(1.9);
      scene.tweens.add({ targets: chest, scale: 1.55, duration: 260, ease: 'Back.Out' });
      scene.tweens.add({ targets: glow, alpha: { from: 0.95, to: 0.45 }, duration: 600 });
      audio.play('coin');
      for (let k = 0; k < 12; k++) {
        const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.8;
        const sp = 260 + Math.random() * 200;
        spawnFx('coin', W / 2 + cx, 380, { life: 0.9, s0: 0.5, s1: 0.4, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, g: 900, spin: (Math.random() - 0.5) * 10, screen: true });
      }
    } });
    tiles.forEach((t, i) => {
      // מימין לשמאל
      const x = total / 2 - 12 - tw / 2 - i * tw;
      const tile = scene.add.container(x, 406);
      tile.add(nine(scene, 0, 0, 'panel_card', 92, 96, 14));
      if (t.item && sum.item) tile.add(itemIcon(scene, 0, -12, sum.item, sum.item.slot, 60));
      else tile.add(img(scene, 0, -14, t.icon!, 0.95));
      tile.add(txt(scene, 0, 30, t.label, 19, t.color, { weight: '900' }));
      c.add(tile);
      tile.setScale(0);
      scene.tweens.add({ targets: tile, scale: 1, delay: 1650 + i * 130, duration: 240, ease: 'Back.Out', onStart: () => audio.play('coin') });
    });
  } else if (r.mode === 'daily') {
    c.add(nine(scene, 0, 380, 'panel_parch', 560, 120, 22));
    c.add(txt(scene, 0, 362, 'הפרס של היום כבר התקבל', 26, C.ink, { weight: '900' }));
    c.add(txt(scene, 0, 400, 'אפשר להמשיך לשחק כדי לשפר את התוצאה', 20, C.brown, { weight: '700' }));
  }
  if (r.mode === 'daily') {
    const ch = sum as ChallengeSummary;
    if (ch.streak > 0) lines.push(`רצף: ${ch.streak} ${ch.streak === 1 ? 'יום' : 'ימים'}`);
    if (r.time) lines.push(`זמן: ${mmss(r.time)}${ch.newBest ? ' · שיא חדש!' : ''}`);
    if (r.modifier) lines.push(`שינוי היום: ${MODIFIERS[r.modifier].name}`);
  } else {
    if (sum.item) lines.push(`פריט חדש: ${itemName(sum.item)}`);
    if (sum.fallen > 0) lines.push(fallenText(sum.fallen, sum.returned, 'חזרו למחנה', 'חזר למחנה'));
    if (sum.levelUps > 0) lines.push(`הגיבור עלה לרמה ${s.heroLvl}!`);
  }
  for (const id of r.newUnits) lines.push(`יחידה חדשה נפתחה: ${UNITS[id].name}`);
  if (r.mode === 'normal' && r.level === CAMPAIGN_END && sum.firstClear) lines.unshift('הבסת את שר השדים! נפתחו מדבר הסופות, מצב קשה ואתגר יומי');
  if (r.mode === 'normal' && r.level === LEVEL_COUNT && sum.firstClear) lines.unshift('כל הכבוד! הבסת את סולטן הסופה!');
  lines.slice(0, 3).forEach((l, i) => c.add(txt(scene, 0, 492 + i * 28, l, 21, i === 0 && sum.item && r.mode !== 'daily' ? C.cream : C.gold, { weight: '900' })));

  if (r.mode === 'daily') {
    c.add(button(scene, 150, 626, 264, 80, 'למחנה', 'orange', () => go(scene, 'Home'), { size: 36 }));
    c.add(button(scene, -150, 626, 264, 80, 'שחק שוב', 'brown', again, { size: 34 }));
    return;
  }
  const last = r.level >= LEVEL_COUNT;
  c.add(button(scene, 150, 626, 264, 80, last ? 'למפה' : 'המשך', 'orange', () => go(scene, 'Map', { focus: Math.min(LEVEL_COUNT, r.level + 1), mode: r.mode }), { size: 38 }));
  c.add(button(scene, -150, 626, 264, 80, 'שחק שוב', 'brown', again, { size: 34 }));
}
