// מפת העולם
import Phaser from 'phaser';
import { G, W, V, go, setupScene, fmt, persist } from '../core';
import { img } from '../art/svg';
import { charIcon, REGION_BG } from '../art/sprites';
import { button, topBar, txt, C, nine, modal, toast, pressable, type TopBar } from '../ui/widgets';
import { REGIONS, LEVEL_COUNT, levelDef, ENEMIES, ENEMY_TIP, CAMPAIGN_END, type EnemyId, type LevelDef } from '../game/data';
import { currentLevel, isLevelUnlocked, levelRewards, recommendedPower, totalPower, isBossLevel, POTION_COST, MAX_EXTRA_POTIONS, BASE_POTIONS } from '../game/economy';
import { audio } from '../audio';
import { hardUnlocked, isHardLevelUnlocked, currentHardLevel, hardLevelDef, hardRewards } from '../game/modes';
import { L } from '../core';

/** רוחב כל אזור במפה: 12 שלבים ב-1100 יחידות */
const MAP_REGION_W = 1100;
const mapRegionW = (r: number) => Math.round((MAP_REGION_W * [12, 12, 12, 12, 15][r]) / 12);
const REGION_X = REGIONS.map((_, r) => REGIONS.slice(0, r).reduce((a, __, k) => a + mapRegionW(k), 0));
const WORLD_W = REGION_X[REGIONS.length - 1] + mapRegionW(REGIONS.length - 1);
export const nodeX = (i: number) => 52 + i * (MAP_REGION_W / 12);
export const nodeY = (i: number) => 408 + 105 * Math.sin(i * 0.85) + 34 * Math.sin(i * 0.37 + 1);

export class MapScene extends Phaser.Scene {
  private world!: Phaser.GameObjects.Container;
  private scrollX = 0;
  private vel = 0;
  private dragging = false;
  private lastX = 0;
  private modalOpen = false;
  private top!: TopBar;

  constructor() {
    super('Map');
  }

  private hard = false;

  create(data: { focus?: number; mode?: string }) {
    audio.setMode('camp');
    this.modalOpen = false;
    this.hard = data?.mode === 'hard' && hardUnlocked(G.save);
    const s = G.save;
    this.world = this.add.container(0, 0);
    this.paintRegions();
    // השביל
    const pts: Phaser.Math.Vector2[] = [new Phaser.Math.Vector2(-40, nodeY(-1))];
    for (let i = 0; i < LEVEL_COUNT; i++) pts.push(new Phaser.Math.Vector2(nodeX(i), nodeY(i) + 8));
    const curve = new Phaser.Curves.Spline(pts);
    const g = this.add.graphics();
    g.lineStyle(34, 0x2b1a10, 0.3);
    curve.draw(g, 400);
    g.lineStyle(24, 0xf6e7bf, 0.95);
    curve.draw(g, 400);
    g.lineStyle(10, 0xfffaf0, 0.5);
    curve.draw(g, 400);
    this.world.add(g);
    // מצב קשה: המפה מוחשכת בגוון אדום
    if (this.hard) this.world.add(this.add.rectangle(WORLD_W / 2, 360, WORLD_W, 720, 0x4a0812, 0.42));
    for (let r = 0; r < REGIONS.length; r++) {
      const cx = REGION_X[r] + mapRegionW(r) / 2;
      const t = txt(this, cx, 196, REGIONS[r], 30, C.cream, { weight: '900' });
      this.world.add(nine(this, cx, 196, 'pill', t.width + 44, 54, 20));
      this.world.add(t);
    }
    const cur = this.hard ? currentHardLevel(s) : currentLevel(s);
    for (let i = 0; i < LEVEL_COUNT; i++) this.world.add(this.makeNode(i + 1, cur));

    this.top = topBar(this, this.hard ? 'מצב קשה' : 'מפת העולם');
    this.modeTabs();
    button(this, W / 2, 664, 250, 68, 'חזרה למחנה', 'orange', () => go(this, 'Home'), { size: 30 });

    const focus = data?.focus ?? cur;
    this.scrollX = this.clamp(nodeX(focus - 1) - W / 2);
    this.world.x = -this.scrollX;

    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (this.modalOpen || p.worldY < 196) return;
      this.dragging = true;
      this.lastX = p.worldX;
      this.vel = 0;
    });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (!this.dragging || !p.isDown) return;
      const dx = p.worldX - this.lastX;
      this.lastX = p.worldX;
      this.scrollX = this.clamp(this.scrollX - dx);
      this.vel = -dx * 60;
    });
    this.input.on('pointerup', () => (this.dragging = false));
    this.input.on('wheel', (_p: unknown, _o: unknown, dx: number, dy: number) => {
      if (!this.modalOpen) this.scrollX = this.clamp(this.scrollX + dx + dy);
    });
    setupScene(this);
  }

  /**
   * רקע המפה: הציור של כל אזור, מטושטש ומוחשך, עם מעבר רך בין אזור לאזור.
   * כל תמונה גולשת מעט לאזור הבא, ושם היא דועכת בהדרגה.
   */
  private paintRegions() {
    const FEATHER = 220;
    for (let r = 0; r < REGIONS.length; r++) {
      const key = `bgb_${Math.min(r, REGION_BG.length - 1)}`;
      const name = `mapbg_${r}`;
      const w = mapRegionW(r) + (r < REGIONS.length - 1 ? FEATHER : 0);
      if (!this.textures.exists(name)) {
        const src = this.textures.get(key).getSourceImage() as HTMLCanvasElement;
        const H0 = 720;
        const c = document.createElement('canvas');
        c.width = Math.round(w / 2);
        c.height = H0 / 2;
        const ctx = c.getContext('2d')!;
        ctx.imageSmoothingQuality = 'high';
        const s = Math.max(c.width / src.width, c.height / src.height);
        ctx.drawImage(src, (c.width - src.width * s) / 2, (c.height - src.height * s) / 2, src.width * s, src.height * s);
        if (r < REGIONS.length - 1) {
          // הקצה הימני דועך לשקיפות, מעל תחילת האזור הבא
          ctx.globalCompositeOperation = 'destination-out';
          const fw = FEATHER / 2;
          const g = ctx.createLinearGradient(c.width - fw, 0, c.width, 0);
          g.addColorStop(0, 'rgba(0,0,0,0)');
          g.addColorStop(1, 'rgba(0,0,0,1)');
          ctx.fillStyle = g;
          ctx.fillRect(c.width - fw, 0, fw, c.height);
        }
        this.textures.addCanvas(name, c);
      }
    }
    // מציירים מהאחרון לראשון, כך שהקצה הדועך של כל אזור מונח מעל האזור הבא
    for (let r = REGIONS.length - 1; r >= 0; r--) this.world.add(this.add.image(REGION_X[r], 0, `mapbg_${r}`).setOrigin(0, 0).setScale(2));
  }

  /** לשוניות מצב: רגיל / קשה (מצב קשה נפתח אחרי סיום המערכה) */
  private modeTabs() {
    const unlocked = hardUnlocked(G.save);
    const mk = (x: number, label: string, hard: boolean) => {
      const on = this.hard === hard;
      const c = this.add.container(x, 166);
      c.add(nine(this, 0, 0, on ? (hard ? 'panel_card' : 'panel_parch') : 'pill', 132, 50, 16));
      if (hard && !unlocked) c.add(img(this, -44, 0, 'lock', 0.45));
      else if (hard) c.add(img(this, -44, -1, 'ic_hard', 0.5));
      c.add(txt(this, hard ? 10 : 0, -1, label, 22, on && !hard ? C.ink : C.cream, { weight: '900' }));
      pressable(this, c, 132, 50, () => {
        if (this.modalOpen || this.hard === hard) return;
        if (hard && !unlocked) {
          audio.play('error');
          toast(this, `מצב קשה נפתח אחרי ניצחון בשלב ${CAMPAIGN_END}`);
          return;
        }
        go(this, 'Map', { mode: hard ? 'hard' : 'normal' });
      });
    };
    mk(L(110), 'רגיל', false);
    mk(L(252), 'קשה', true);
  }

  /** הגלילה מוגבלת כך שהמפה תמיד ממלאת את כל רוחב המסך */
  private clamp(x: number) {
    return Phaser.Math.Clamp(x, V.ex, WORLD_W - W - V.ex);
  }

  update(_t: number, dms: number) {
    const dt = Math.min(0.05, dms / 1000);
    if (!this.dragging && Math.abs(this.vel) > 5) {
      this.scrollX = this.clamp(this.scrollX + this.vel * dt);
      this.vel *= Math.pow(0.04, dt);
    }
    this.world.x = -this.scrollX;
  }

  private makeNode(n: number, cur: number): Phaser.GameObjects.Container {
    const s = G.save;
    const i = n - 1;
    const c = this.add.container(nodeX(i), nodeY(i));
    const stars = this.hard ? s.hard.stars[i] : s.stars[i];
    const unlocked = this.hard ? isHardLevelUnlocked(s, n) : isLevelUnlocked(s, n);
    const boss = isBossLevel(n);
    const isCur = n === cur && stars === 0;
    if (isCur) {
      const gl = img(this, 0, 0, 'glow', 3.4).setTint(0xfff3a0).setAlpha(0.8);
      c.add(gl);
      this.tweens.add({ targets: gl, alpha: 0.3, scale: gl.scale * 1.25, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    }
    const body = this.add.container(0, 0);
    c.add(body);
    if (boss) {
      const b = img(this, 0, -14, 'node_boss', 0.92);
      if (!unlocked) b.setTint(0x777777);
      body.add(b);
      body.add(txt(this, 0, 50, String(n), 22, C.cream, { weight: '900' }));
    } else {
      // במצב קשה: צמתים בגוון אדום-כתום
      const key = !unlocked ? 'node_grey' : isCur ? 'node_gold' : this.hard ? 'node_gold' : stars > 0 ? 'node_blue' : 'node_green';
      const nodeImg = img(this, 0, 0, key, 1);
      if (this.hard && unlocked && !isCur) nodeImg.setTint(stars > 0 ? 0xff7a5a : 0xffa070);
      body.add(nodeImg);
      if (unlocked) body.add(txt(this, 0, -2, String(n), 26, C.cream, { weight: '900' }));
      else body.add(img(this, 0, -3, 'lock', 0.6));
    }
    if (isCur) this.tweens.add({ targets: body, scale: 1.12, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    if (stars > 0) for (let k = 0; k < 3; k++) c.add(img(this, (k - 1) * 22, (boss ? -78 : -36) - (k === 1 ? 6 : 0), k < stars ? 'star' : 'star_empty', 0.48));
    pressable(this, c, 76, 76, () => {
      if (this.modalOpen) return;
      if (!unlocked) {
        audio.play('error');
        toast(this, this.hard && s.stars[i] <= 0 ? 'נצח קודם את השלב במצב רגיל' : 'השלב נעול - נצח את השלב הקודם');
        return;
      }
      this.openLevel(n);
    });
    return c;
  }

  private openLevel(n: number) {
    const s = G.save;
    const lv: LevelDef = this.hard ? hardLevelDef(n) : levelDef(n);
    this.modalOpen = true;
    this.vel = 0;
    let extra = 0;
    let started = false;
    const m = modal(this, 620, 560, undefined, () => {
      this.modalOpen = false;
      // שיקויים שנקנו ולא נוצלו מוחזרים
      if (!started && extra > 0) {
        s.gems += extra * POTION_COST;
        persist();
        this.top.refresh();
      }
    });
    const c = m.c;
    c.add(txt(this, 0, -222, `${this.hard ? 'מצב קשה · ' : ''}שלב ${n} · ${lv.name}`, 34, this.hard ? '#8a1c1c' : C.ink, { weight: '900' }));
    c.add(txt(this, 0, -182, `${REGIONS[lv.region]}${lv.boss ? ` · בוס: ${ENEMIES[lv.boss].name}` : ''} · ${lv.waves.length} גלים`, 21, lv.boss ? '#b3261e' : '#8a6a3a', { weight: '700' }));
    const rec = recommendedPower(n, lv);
    const mine = totalPower(s);
    c.add(nine(this, 0, -126, 'panel_row', 540, 60, 14));
    c.add(txt(this, 250, -126, `עוצמה מומלצת: ${fmt(rec)}`, 22, C.ink, { ox: 1, weight: '900' }));
    c.add(txt(this, -250, -126, `העוצמה שלך: ${fmt(mine)}`, 22, mine >= rec ? '#2a7a2a' : '#b3261e', { ox: 0, weight: '900' }));
    // אויבים
    c.add(txt(this, 250, -74, 'אויבים', 22, '#8a6a3a', { ox: 1, weight: '900' }));
    const counts = new Map<EnemyId, number>();
    for (const w of lv.waves) for (const g of w) counts.set(g.kind, (counts.get(g.kind) ?? 0) + g.count);
    // כל סוגי האויבים נכנסים בשורה אחת, גם כשיש הרבה סוגים
    const kinds = [...counts.keys()];
    const step = Math.min(92, 420 / Math.max(1, kinds.length - 1));
    const k = Math.min(0.8, step / 100);
    kinds.forEach((kind, j) => {
      const ex = 160 - j * step;
      const big = ENEMIES[kind].role === 'boss';
      c.add(charIcon(this, ex, -32, kind, (big ? 78 : 68) * Math.min(1, k / 0.8), -1));
      c.add(txt(this, ex, 10, `×${counts.get(kind)}`, 19, C.ink, { weight: '900' }));
    });
    const tipKind = kinds.find((kd) => ENEMY_TIP[kd]);
    if (tipKind) c.add(txt(this, 0, 32, `${ENEMIES[tipKind].name}: ${ENEMY_TIP[tipKind]}`, 17, '#8a1c1c', { weight: '700' }));
    // פרסים
    const prev = this.hard ? s.hard.stars[n - 1] : s.stars[n - 1];
    const rw = this.hard ? hardRewards(n, 3, prev) : levelRewards(n, 3, prev);
    c.add(nine(this, 0, 74, 'panel_row', 540, 56, 14));
    c.add(txt(this, 250, 74, 'פרסים', 22, '#8a6a3a', { ox: 1, weight: '900' }));
    const chip = (x: number, icon: string, v: string) => {
      c.add(img(this, x + 30, 74, icon, 0.62));
      c.add(txt(this, x + 8, 74, v, 22, C.ink, { ox: 1, weight: '900' }));
    };
    chip(120, 'coin', fmt(rw.gold));
    chip(-10, 'ic_xp', fmt(rw.xp));
    if (rw.gems > 0) chip(-130, 'gem', String(rw.gems));
    if (prev >= 3) c.add(txt(this, -250, 74, 'משחק חוזר', 17, '#8a6a3a', { ox: 0 }));
    // שיקוי נוסף
    const potTxt = txt(this, 250, 140, '', 21, C.ink, { ox: 1, weight: '900' });
    c.add(img(this, 60, 140, 'ic_potion', 0.6));
    c.add(potTxt);
    const upd = () => potTxt.setText(`‫שיקויים לקרב: ${BASE_POTIONS + extra}‬`);
    upd();
    const potBtn = button(this, -150, 140, 220, 56, 'שיקוי נוסף', 'blue', () => {
      if (extra >= MAX_EXTRA_POTIONS) return toast(this, 'הגעת למספר השיקויים המרבי');
      if (s.gems < POTION_COST) {
        audio.play('error');
        return toast(this, 'אין מספיק יהלומים');
      }
      s.gems -= POTION_COST;
      extra++;
      audio.play('potion');
      persist();
      this.top.refresh();
      upd();
    }, { size: 19, sub: `${POTION_COST}`, subIcon: 'gem', subSize: 17 });
    c.add(potBtn);
    c.add(button(this, 0, 220, 300, 80, 'התחל', 'orange', () => {
      started = true;
      go(this, 'Battle', { level: n, potions: BASE_POTIONS + extra, mode: this.hard ? 'hard' : 'normal' });
    }, { size: 40 }));
  }
}
