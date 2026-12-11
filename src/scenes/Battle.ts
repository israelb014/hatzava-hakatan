// מסך הקרב (כולל קרב בוס, ניצחון והפסד)
import Phaser from 'phaser';
import { G, V, W, H, L, R, setupScene, fmt, persist } from '../core';
import { img, setFrame, FRAMES } from '../art/svg';
import { Actor } from '../art/actor';
import { SPRITES } from '../art/sprites';
import { Scenery } from '../ui/scenery';
import { button, txt, C, nine, modal, roundBtn, bar, setT, versionLabel, toast, type Bar, type Modal } from '../ui/widgets';
import { levelDef, ENEMIES, UNIT_IDS, SKILL_CD, type LevelDef, type UnitId } from '../game/data';
import { heroStats, applyBattle, isUnlocked, highestCleared, REVIVE_COST, BASE_POTIONS, type BattleSummary } from '../game/economy';
import { hardLevelDef, applyHardBattle, todayChallenge, dailyChallenge, challengeArmy, applyChallenge, type Challenge } from '../game/modes';
import { showResult, type BattleMode } from './battle/results';
import { BattleSim, FIELD_W, type Ent, type SimEvent } from '../game/sim';
import { audio } from '../audio';

const Y0 = 398;
const Y1 = 560;
/** קו הקרקע של הרקע המצויר: באמצע רצועת ההליכה */
const GROUND_LINE = 480;
const MAX_NUMS = 12;
const yOf = (e: Ent) => Y0 + e.y * (Y1 - Y0);


interface Fx {
  im: Phaser.GameObjects.Image;
  wx: number;
  y: number;
  vx: number;
  vy: number;
  g: number;
  life: number;
  max: number;
  s0: number;
  s1: number;
  rot: number;
  a0: number;
  base: number;
  screen: boolean;
}
interface Proj {
  im: Phaser.GameObjects.Image;
  /** צלף: שובל דועך */
  trail: boolean;
  trailT: number;
  /** כדור אש של שמאן: אבק בפגיעה */
  dust: boolean;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  t: number;
  dur: number;
  arc: number;
}
/** טבעת הדף שמצוירת בקוד (פיצוץ קסם, גל הלם של בוס) */
interface Ring {
  g: Phaser.GameObjects.Graphics;
  wx: number;
  y: number;
  r0: number;
  r1: number;
  life: number;
  max: number;
  color: number;
  w: number;
  flat: number;
}
interface Num {
  bt: Phaser.GameObjects.BitmapText;
  wx: number;
  y: number;
  life: number;
}

export class BattleScene extends Phaser.Scene {
  private level = 1;
  private potions0 = BASE_POTIONS;
  private lv!: LevelDef;
  private sim!: BattleSim;
  private scenery!: Scenery;
  private camX = 0;
  private puppets = new Map<number, Actor>();
  private pool: Actor[] = [];
  private dying: { p: Actor; wx: number }[] = [];
  private rings: Ring[] = [];
  private ringPool: Phaser.GameObjects.Graphics[] = [];
  private summonFx = 0;
  private fx: Fx[] = [];
  private fxPool: Phaser.GameObjects.Image[] = [];
  private projs: Proj[] = [];
  private projPool: Phaser.GameObjects.Image[] = [];
  private nums: Num[] = [];
  private numPool: Phaser.GameObjects.BitmapText[] = [];
  private tele: { im: Phaser.GameObjects.Image; wx: number; t: number; dur: number; r: number }[] = [];
  private hpG!: Phaser.GameObjects.Graphics;
  private cdG!: Phaser.GameObjects.Graphics;
  private paused = false;
  private ended = false;
  private moveL = false;
  private moveR = false;
  private keys!: Record<string, Phaser.Input.Keyboard.Key>;
  private heroBar!: Bar;
  private bossBar: Bar | null = null;
  private bossUi!: Phaser.GameObjects.Container;
  private waveT!: Phaser.GameObjects.Text;
  private allyT!: Phaser.GameObjects.Text;
  private enemyT!: Phaser.GameObjects.Text;
  private potT!: Phaser.GameObjects.Text;
  private cdT: Phaser.GameObjects.Text[] = [];
  private skillPos: [number, number][] = [];
  private totalAllies = 0;
  private totalEnemies = 0;
  private buffGlow!: Phaser.GameObjects.Image;
  private time0 = 0;
  private dmgAcc = new Map<number, { e: Ent; sum: number; big: boolean; t: number; h: number }>();
  private heroRing!: Phaser.GameObjects.Image;
  private hudBtns: { c: Phaser.GameObjects.Container; x: number; y: number }[] = [];
  private waveRing: [number, number] = [0, 0];

  constructor() {
    super('Battle');
  }

  private mode: BattleMode = 'normal';
  private challenge: Challenge | null = null;

  private challengeDay = '';

  init(data: { level?: number; potions?: number; mode?: BattleMode; day?: string }) {
    this.mode = data.mode ?? 'normal';
    this.challengeDay = data.day ?? '';
    this.level = data.level ?? 1;
    this.potions0 = data.potions ?? BASE_POTIONS;
  }

  create() {
    const s = G.save;
    this.challenge = null;
    if (this.mode === 'daily') {
      // האתגר של היום שהוצג בחלון (גם אם עברה חצות בינתיים)
      this.challenge = this.challengeDay ? dailyChallenge(this.challengeDay, highestCleared(s)) : todayChallenge(s);
      this.lv = this.challenge.level;
      this.level = this.challenge.base;
    } else this.lv = this.mode === 'hard' ? hardLevelDef(this.level) : levelDef(this.level);
    const boss = !!this.lv.boss;
    audio.setMode(boss ? 'boss' : 'battle', this.lv.region);
    this.puppets.clear();
    this.bossBar = null;
    this.pool = [];
    this.dying = [];
    this.fx = [];
    this.fxPool = [];
    this.projs = [];
    this.projPool = [];
    this.nums = [];
    this.numPool = [];
    this.tele = [];
    this.rings = [];
    this.ringPool = [];
    this.summonFx = 0;
    this.cdT = [];
    this.paused = false;
    this.ended = false;
    this.moveL = this.moveR = false;
    this.camX = 0;
    this.time0 = 0;
    this.dmgAcc.clear();

    this.hudBtns = [];
    this.scenery = new Scenery(this, this.lv.region, boss, GROUND_LINE);
    this.heroRing = img(this, 0, 0, 'ringflat', 1.05).setTint(0xffe27a).setDepth(6);
    this.buffGlow = img(this, 0, 0, 'glow', 5).setTint(0xffd23e).setAlpha(0).setDepth(6);
    this.hpG = this.add.graphics().setDepth(790);

    let army: Partial<Record<UnitId, { lvl: number; count: number }>> = {};
    if (this.challenge) army = challengeArmy(s, this.challenge.modifier);
    else for (const id of UNIT_IDS) if (s.units[id].count > 0) army[id] = { ...s.units[id] };
    this.sim = new BattleSim({ level: this.lv, hero: heroStats(s), army, skills: s.skills, potions: this.potions0 });
    this.totalAllies = this.sim.alive(0);
    this.totalEnemies = this.sim.enemiesTotal();
    this.buildHudTracked(boss);
    this.handleEvents();
    this.syncPuppets(0);

    const kb = this.input.keyboard!;
    this.keys = kb.addKeys('LEFT,RIGHT,A,D,SPACE,ONE,TWO,THREE,Q,ESC,P', false) as Record<string, Phaser.Input.Keyboard.Key>;
    kb.on('keydown-ONE', () => this.skill(0));
    kb.on('keydown-TWO', () => this.skill(1));
    kb.on('keydown-THREE', () => this.skill(2));
    kb.on('keydown-Q', () => this.potion());
    kb.on('keydown-ESC', () => this.togglePause());
    kb.on('keydown-P', () => this.togglePause());
    // המשחק עובר לרקע (מעבר אפליקציה, נעילת מסך): הקרב נעצר עם תפריט השהיה
    const onHidden = () => this.togglePause();
    this.game.events.on(Phaser.Core.Events.HIDDEN, onHidden);
    G.onBack = () => {
      if (this.paused || this.ended) return false;
      this.togglePause();
      return true;
    };
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      kb.removeAllListeners();
      this.game.events.off(Phaser.Core.Events.HIDDEN, onHidden);
      G.onBack = null;
    });

    if (this.mode === 'normal' && this.level === 1 && s.stars[0] === 0) {
      const tip = this.add.container(W / 2, 596).setDepth(950);
      const t = txt(this, 0, 0, 'הזז את הגיבור עם החצים · הפעל כישורים ושיקויים מימין', 22, C.cream, { weight: '700' });
      tip.add(nine(this, 0, 0, 'pill', t.width + 40, 48, 20));
      tip.add(t);
      this.tweens.add({ targets: tip, alpha: 0, delay: 6500, duration: 600, onComplete: () => tip.destroy() });
    }
    setupScene(this);
  }

  /** שינוי גודל חלון באמצע קרב: רק מיישרים מחדש את המצלמה, הקרב ממשיך */
  onResize() {
    const cam = this.cameras.main;
    cam.setZoom(G.res);
    cam.centerOn(W / 2, H / 2);
    // הנוף והממשק בנויים לפי רוחב המסך - בונים אותם מחדש לפי הרוחב החדש
    this.scenery.destroy();
    this.scenery = new Scenery(this, this.lv.region, !!this.lv.boss, GROUND_LINE);
    for (const o of this.hudObjs) o.destroy();
    this.buildHudTracked(!!this.lv.boss);
    if (this.sim.bossEnt) this.bossUi.setVisible(true);
  }

  private hudObjs: Phaser.GameObjects.GameObject[] = [];

  /** בונה את הממשק ושומר את האובייקטים שלו, כדי שאפשר יהיה לבנות אותו מחדש */
  private buildHudTracked(boss: boolean) {
    const before = new Set(this.children.list);
    this.skillPos = [];
    this.hudBtns = [];
    this.cdT = [];
    this.bossBar = null;
    this.buildHud(boss);
    this.hudObjs = this.children.list.filter((o) => !before.has(o));
  }

  // ---------- HUD ----------
  private buildHud(boss: boolean) {
    const D = 900;
    roundBtn(this, L(54), 52, 'round_dark', 'ic_pause', 68, () => this.togglePause()).setDepth(D);
    nine(this, L(168), 52, 'pill', 140, 48, 20).setDepth(D);
    this.waveT = txt(this, L(184), 52, '', 23, C.cream, { weight: '900' }).setDepth(D);
    // טבעת התקדמות הגלים
    this.waveRing = [L(122), 52];
    // גיבור
    nine(this, R(1126), 40, 'pill', 280, 50, 20).setDepth(D);
    this.heroBar = bar(this, R(1040), 28, 220, 24, 0x6fd04a, '', 16);
    this.heroBar.g.setDepth(D);
    this.heroBar.t!.setDepth(D);
    img(this, R(1006), 46, 'portrait_ring', 0.66).setDepth(D);
    img(this, R(1006), 46, 'por_hero', 0.72).setDepth(D);
    nine(this, R(1196), 92, 'pill', 132, 40, 18).setDepth(D);
    img(this, R(1240), 92, 'ic_helmet', 0.5).setDepth(D);
    this.allyT = txt(this, R(1218), 92, '', 20, C.cream, { ox: 1, weight: '900' }).setDepth(D);
    nine(this, R(1196), 138, 'pill', 132, 40, 18).setDepth(D);
    img(this, R(1240), 138, 'ic_boss', 0.5).setDepth(D);
    this.enemyT = txt(this, R(1218), 138, '', 20, '#ff9a88', { ox: 1, weight: '900' }).setDepth(D);
    // בוס
    this.bossUi = this.add.container(W / 2, 0).setDepth(D).setVisible(false);
    if (boss) {
      this.bossUi.add(nine(this, 0, 40, 'banner', 460, 78, 90, 0, 0));
      this.bossUi.add(txt(this, 0, 30, `בוס: ${ENEMIES[this.lv.boss!].name}`, 30, C.ink, { weight: '900' }));
      this.bossBar = bar(this, -300, 82, 600, 24, 0xe0342c);
      this.bossUi.add(this.bossBar.g);
    }
    // תנועה
    const mv = (x: number, icon: string, set: (v: boolean) => void) => {
      const c = this.add.container(x, 640).setDepth(D);
      this.hudBtns.push({ c, x, y: 640 });
      c.add(img(this, 0, 0, 'round_dark', 1.12).setAlpha(0.9));
      c.add(img(this, 0, 0, icon, 1.2));
      c.setSize(124, 124).setInteractive();
      c.on('pointerdown', () => {
        set(true);
        c.setScale(0.93);
      });
      const off = () => {
        set(false);
        c.setScale(1);
      };
      c.on('pointerup', off);
      c.on('pointerout', off);
    };
    mv(L(84), 'ic_left', (v) => (this.moveL = v));
    mv(L(218), 'ic_right', (v) => (this.moveR = v));
    // כישורים ושיקוי
    this.cdG = this.add.graphics().setDepth(D + 1);
    const keys = ['round_orange', 'round_blue', 'round_teal'];
    // כפתורי הכישורים והשיקוי קטנים ב-15% ומעוגנים לפינה הימנית
    for (let i = 0; i < 3; i++) {
      const x = R(1132 - (2 - i) * 100);
      this.skillPos.length = 3;
      this.skillPos[i] = [x, 656];
      const b = roundBtn(this, x, 656, keys[i], `ic_skill${i}`, 92, () => this.skill(i)).setDepth(D);
      this.hudBtns.push({ c: b, x, y: 656 });
      this.cdT[i] = txt(this, x, 656, '', 29, C.cream, { weight: '900' }).setDepth(D + 2);
    }
    const px = R(1228);
    const pot = roundBtn(this, px, 660, 'round_dark', 'ic_potion', 82, () => this.potion()).setDepth(D);
    this.hudBtns.push({ c: pot, x: px, y: 660 });
    img(this, px + 30, 630, 'round_red', 0.32).setDepth(D + 1);
    this.potT = txt(this, px + 30, 629, '', 18, C.cream, { weight: '900' }).setDepth(D + 2);
    versionLabel(this);
  }

  private skill(i: number) {
    if (this.paused || this.ended) return;
    if (!this.sim.useSkill(i)) audio.play('error');
  }

  private potion() {
    if (this.paused || this.ended) return;
    if (!this.sim.usePotion()) {
      audio.play('error');
      if (this.sim.potions <= 0) toast(this, 'נגמרו השיקויים');
    }
  }

  private togglePause() {
    if (this.ended || this.paused) return;
    this.paused = true;
    // לחיצה על כפתור תנועה שנקטעה (מעבר לרקע) לא תשאיר את הגיבור הולך
    this.moveL = this.moveR = false;
    const m = modal(this, 460, 340, 'הקרב מושהה', () => (this.paused = false), false);
    m.c.add(
      button(this, 0, -10, 300, 76, 'המשך', 'green', () => m.close(), { size: 36 }),
    );
    m.c.add(
      button(this, 0, 84, 300, 66, 'נסיגה', 'red', () => {
        m.close();
        this.sim.giveUp();
      }, { size: 30 }),
    );
  }

  // ---------- לולאה ----------
  update(_t: number, dms: number) {
    const dt = Math.min(0.05, dms / 1000);
    this.scenery.tick(dt);
    if (!this.paused) {
      if (!this.ended && this.sim.state === 'run') {
        const k = this.keys;
        const l = this.moveL || k.LEFT.isDown || k.A.isDown;
        const r = this.moveR || k.RIGHT.isDown || k.D.isDown;
        this.sim.heroMove = l === r ? 0 : l ? -1 : 1;
        if (k.SPACE.isDown) this.sim.heroStrike();
        this.sim.step(dt);
        this.time0 += dt;
      }
      this.handleEvents();
      this.syncPuppets(dt);
      this.tickFx(dt);
    }
    this.updateHud();
  }

  private onScreen(wx: number) {
    const x = wx - this.camX;
    return x > -V.ex - 80 && x < W + V.ex + 80;
  }

  private getPuppet(e: Ent): Actor {
    let p = this.pool.pop();
    if (p) p.setChar(e.kind).setVisible(true).setActive(true);
    else p = new Actor(this, e.kind);
    p.speed = e.speed;
    // מתופף ואביר מגן: טבעת צבעונית רכה מתחת לרגליים
    if (e.aura > 0) p.setRing(0xffd23e, p.w * 0.62);
    else if (e.taunt) p.setRing(0x6ab8ff, p.w * 0.6);
    p.face(e.face);
    this.puppets.set(e.id, p);
    return p;
  }

  private handleEvents() {
    const ev = this.sim.events;
    for (let i = 0; i < ev.length; i++) this.onEvent(ev[i]);
    ev.length = 0;
  }

  private onEvent(e: SimEvent) {
    switch (e.t) {
      case 'spawn': {
        const p = this.getPuppet(e.e);
        const boss = this.sim.bossEnt;
        if (e.e.boss) {
          // כניסת בוס: נוחת מלמעלה, אבק ורעידה
          p.entrance();
          this.time.delayedCall(420, () => {
            this.cameras.main.shake(420, 0.01);
            this.dustBurst(e.e.x, yOf(e.e), 9, 1.3);
            this.ring(e.e.x, yOf(e.e), 30, 260, 0xffd8a0, 0.6, 10);
          });
          this.bossUi.setVisible(true);
          audio.play('boss');
          this.centerText(`${ENEMIES[this.lv.boss!].name} הגיע!`, '#ff6a55');
        } else if (boss && !boss.dead && e.e.side === 1 && Math.abs(e.e.x - boss.x) < 160 && this.onScreen(e.e.x)) {
          // זימון: הבוס זוהר, גל הלם, והמזומנים מופיעים מתוך ענן אבק
          p.entrance();
          this.dustBurst(e.e.x, yOf(e.e), 3, 0.7);
          if (this.time0 - this.summonFx > 0.6) {
            this.summonFx = this.time0;
            this.bossGlow(boss, 0xc070ff);
          }
        }
        break;
      }
      case 'attack': {
        const p = this.puppets.get(e.e.id);
        if (!p) break;
        p.face(e.e.face);
        p.attack();
        if (!this.onScreen(e.e.x)) break;
        const st = p.style;
        audio.play(st === 'shoot' ? 'arrow' : st === 'cast' ? (e.e.role === 'healer' ? 'heal' : 'magic') : 'sword');
        // יחידות כבדות: רעידה קטנה ברגע המכה
        if ((e.e.big || e.e.boss) && e.e.role !== 'mage' && st !== 'cast') {
          const id = e.e.id;
          this.time.delayedCall(e.e.boss ? 350 : 160, () => {
            if (this.puppets.has(id)) this.cameras.main.shake(e.e.boss ? 160 : 110, e.e.boss ? 0.006 : 0.0035);
          });
        }
        if (e.e.hero) this.spawnFx('slash', e.e.x + e.e.face * 44, yOf(e.e) - 50, { life: 0.16, s0: 1.1, s1: 1.7, rot: e.e.face > 0 ? 0 : Math.PI, flipX: e.e.face < 0 });
        break;
      }
      case 'hit': {
        const p = this.puppets.get(e.e.id);
        p?.flash();
        if (!this.onScreen(e.e.x)) break;
        const y = yOf(e.e);
        const hh = (p?.h ?? 80) * 0.75;
        // פגיעות באותה דמות בתוך 250 אלפיות שנייה מתאחדות למספר אחד
        const strong = e.big || e.hero;
        const acc = this.dmgAcc.get(e.e.id);
        if (acc) {
          acc.sum += e.dmg;
          acc.big = acc.big || strong;
        } else {
          this.dmgAcc.set(e.e.id, { e: e.e, sum: e.dmg, big: strong, t: this.time0, h: hh });
          this.spawnFx('spark', e.e.x + (Math.random() - 0.5) * 20, y - hh * 0.6, { life: 0.2, s0: 0.5, s1: e.big ? 1.6 : 1.0, rot: Math.random() * 3 });
        }
        audio.play('hit');
        if (e.e.hero) this.cameras.main.shake(90, 0.004);
        break;
      }
      case 'heal': {
        if (!this.onScreen(e.e.x)) break;
        const y = yOf(e.e);
        const hp = this.puppets.get(e.e.id);
        const hh = hp?.h ?? 80;
        for (let i = 0; i < 3; i++) this.spawnFx('fx_heal', e.e.x + (Math.random() - 0.5) * hh * 0.5, y - hh * (0.2 + Math.random() * 0.6), { life: 0.75, vy: -46, s0: 0.25, s1: 0.55, a0: 0.95 });
        this.num(e.e.x, y - 80, '+' + e.amt, 0x7dfa9a, 0.44);
        break;
      }
      case 'aura': {
        if (!this.onScreen(e.e.x)) break;
        this.spawnFx('ringflat', e.e.x, yOf(e.e) - 4, { life: 0.7, s0: 0.4, s1: e.e.range / 48, tint: 0xffd23e, a0: 0.7 });
        for (let i = 0; i < 3; i++) this.spawnFx('spark', e.e.x + (Math.random() - 0.5) * 40, yOf(e.e) - 70, { life: 0.5, s0: 0.3, s1: 0.6, vy: -60, tint: 0xffe27a });
        break;
      }
      case 'poison': {
        if (!this.onScreen(e.e.x)) break;
        for (let i = 0; i < 4; i++) this.spawnFx('debris', e.e.x + (Math.random() - 0.5) * 30, yOf(e.e) - 40, { life: 0.6, s0: 0.8, s1: 0.4, vy: -40 - Math.random() * 30, vx: (Math.random() - 0.5) * 40, tint: 0x7ae04a, spin: 6 });
        break;
      }
      case 'die': {
        const p = this.puppets.get(e.e.id);
        if (p && this.onScreen(e.e.x)) {
          // רסיסים קטנים בצבע היחידה
          const tint = e.e.side === 0 ? 0xffe9b0 : e.e.kind === 'skel' ? 0xf1ead8 : e.e.kind === 'golem' ? 0xd4a464 : 0xff8a6a;
          const n = e.e.big || e.e.boss ? 10 : 5;
          for (let i = 0; i < n; i++) {
            const a = Math.random() * Math.PI * 2;
            const sp = 90 + Math.random() * 140;
            this.spawnFx('debris', e.e.x, yOf(e.e) - p.h * 0.4, { life: 0.55, s0: 1.2, s1: 0.6, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 120, g: 520, spin: (Math.random() - 0.5) * 18, tint });
          }
          // ענן אבק כשהדמות נופלת
          this.time.delayedCall(260, () => this.dustBurst(e.e.x, yOf(e.e), e.e.big || e.e.boss ? 7 : 4, e.e.big || e.e.boss ? 1.2 : 0.7));
          if (e.e.boss) {
            this.cameras.main.shake(380, 0.01);
            this.spawnFx('glow', e.e.x, yOf(e.e) - 80, { life: 0.7, s0: 3, s1: 10, tint: 0xffd23e });
          }
        }
        if (p) {
          this.puppets.delete(e.e.id);
          p.die();
          this.dying.push({ p, wx: e.e.x });
        }
        if (this.onScreen(e.e.x)) audio.play('death');
        break;
      }
      case 'shot': {
        const y1 = Y0 + e.y1 * (Y1 - Y0) - 40;
        // מרפאה: ניצוצות ריפוי מעל החייל המטופל
        if (e.kind === 'heal') {
          if (!this.onScreen(e.x1)) break;
          for (let i = 0; i < 2; i++) this.spawnFx('fx_heal', e.x1 + (Math.random() - 0.5) * 30, y1 - 10 - Math.random() * 30, { life: 0.6, vy: -40, s0: 0.2, s1: 0.5 });
          break;
        }
        const shooter = e.sid !== undefined ? this.puppets.get(e.sid) : undefined;
        const [mx, my] = shooter ? shooter.muzzle() : [e.side === 0 ? 18 : -18, -44];
        const y0 = Y0 + e.y0 * (Y1 - Y0) + my;
        // הציור לפי היורה: קשת, צלף, קוסם, קשת שדים, שמאן
        const src = e.src ?? '';
        const key = e.kind === 'arrow' ? (src === 'sniper' ? 'fx_bolt' : 'fx_arrow') : e.kind === 'darrow' ? 'fx_demon_arrow' : e.side === 0 ? 'fx_magic_orb' : 'fx_fireball';
        const len = { fx_arrow: 46, fx_bolt: 62, fx_demon_arrow: 52, fx_magic_orb: 46, fx_fireball: 44 }[key] ?? 46;
        const im = this.projPool.pop() ?? this.add.image(0, 0, key);
        im.setTexture(key).setOrigin(0.5).setScale(len / SPRITES[key].w).setFlipX(e.x1 < e.x0).setAlpha(1);
        im.setVisible(true).setDepth(780);
        const dist = Math.abs(e.x1 - e.x0);
        this.projs.push({ im, trail: src === 'sniper', trailT: 0, dust: key === 'fx_fireball', x0: e.x0 + mx, y0, x1: e.x1, y1, t: 0, dur: e.dur, arc: e.kind === 'arrow' || e.kind === 'darrow' ? (src === 'sniper' ? 8 + dist * 0.04 : 30 + dist * 0.16) : 0 });
        break;
      }
      case 'splash': {
        // פיצוץ קסם: טבעת הדף קטנה וזוהר
        const y = Y0 + e.y * (Y1 - Y0);
        this.ring(e.x, y - 4, 8, e.r, 0x8fdcff, 0.32, 5, 0.32);
        this.ring(e.x, y - 34, 4, e.r * 0.5, 0xd8f4ff, 0.24, 3, 1);
        this.spawnFx('glow', e.x, y - 30, { life: 0.3, s0: 1, s1: 3, tint: 0x7fd4ff });
        break;
      }
      case 'telegraph': {
        const im = img(this, 0, (Y0 + Y1) / 2 + 6, 'ringflat', 1).setTint(0xff3a2a).setDepth(7);
        this.tele.push({ im, wx: e.x, t: 0, dur: e.dur, r: e.r });
        // הבוס זוהר וכדורי אש (או סופת חול) עפים אל המטרה
        const boss = this.sim.bossEnt;
        if (boss && !boss.dead) {
          const sand = boss.kind === 'sultan';
          this.bossGlow(boss, sand ? 0xffc870 : boss.kind === 'icegiant' ? 0x9fe0ff : boss.kind === 'spirit' ? 0x9cff7a : 0xff7a2a);
          const bp = this.puppets.get(boss.id);
          const by = yOf(boss) - (bp?.h ?? 200) * 0.6;
          for (let i = 0; i < 3; i++) {
            const tx = e.x + (i - 1) * e.r * 0.45;
            this.time.delayedCall(Math.round(e.dur * 1000 * (0.35 + i * 0.12)), () => {
              if (this.ended) return;
              const key = sand ? 'fx_dust' : 'fx_fireball';
              const im = this.projPool.pop() ?? this.add.image(0, 0, key);
              im.setTexture(key).setOrigin(0.5).setScale(sand ? 0.9 : 0.62).setFlipX(tx < boss.x).setAlpha(1).setVisible(true).setDepth(780);
              const dur = e.dur * (0.65 - i * 0.12);
              this.projs.push({ im, trail: false, trailT: 0, dust: true, x0: boss.x, y0: by, x1: tx, y1: (Y0 + Y1) / 2, t: 0, dur, arc: 120 });
            });
          }
        }
        break;
      }
      case 'blast': {
        audio.play('blast');
        this.cameras.main.shake(260, 0.012);
        const sand = this.sim.bossEnt?.kind === 'sultan';
        const col = sand ? 0xffc870 : 0xff7a2a;
        this.spawnFx('glow', e.x, (Y0 + Y1) / 2, { life: 0.45, s0: 2, s1: 9, tint: col });
        // גל הלם: שתי טבעות שמתרחבות על הקרקע
        this.ring(e.x, (Y0 + Y1) / 2 + 6, 20, e.r * 1.25, col, 0.5, 12, 0.34);
        this.ring(e.x, (Y0 + Y1) / 2 + 6, 10, e.r * 0.9, 0xfff0c0, 0.35, 6, 0.34);
        this.dustBurst(e.x, (Y0 + Y1) / 2 + 10, sand ? 12 : 7, sand ? 1.5 : 1.1);
        for (let i = 0; i < 8; i++) this.spawnFx('spark', e.x + (Math.random() - 0.5) * e.r * 2, Y0 - 20 + Math.random() * (Y1 - Y0), { life: 0.5, s0: 0.8, s1: 2.2, vy: -80, rot: Math.random() * 3, tint: sand ? 0xffe2a0 : undefined });
        break;
      }
      case 'wave':
        if (!(this.lv.boss && e.n === e.total)) this.centerText(`גל ${e.n}/${e.total}`, C.cream);
        break;
      case 'skill': {
        const h = this.sim.hero;
        const y = yOf(h);
        audio.play(e.i === 1 ? 'horn' : e.i === 2 ? 'heal' : 'skill');
        if (e.i === 0) {
          this.cameras.main.shake(180, 0.008);
          this.spawnFx('ringflat', h.x, y - 8, { life: 0.4, s0: 0.5, s1: 3.6, tint: 0xfff0b0 });
          for (let i = 0; i < 6; i++) this.spawnFx('slash', h.x, y - 50, { life: 0.35, s0: 1.6, s1: 2.6, rot: (i / 6) * Math.PI * 2, spin: 14 });
        } else if (e.i === 1) {
          this.centerText('קריאת קרב!', C.gold);
          this.spawnFx('ringflat', h.x, y - 8, { life: 0.7, s0: 0.5, s1: 7, tint: 0xffd23e });
        } else {
          this.spawnFx('ringflat', h.x, y - 8, { life: 0.6, s0: 0.5, s1: 5.4, tint: 0x7dfa9a });
        }
        break;
      }
      case 'potion':
        audio.play('potion');
        break;
      case 'heroDown':
        this.heroDown();
        break;
      case 'revive': {
        const h = this.sim.hero;
        audio.play('upgrade');
        this.spawnFx('glow', h.x, yOf(h) - 50, { life: 0.8, s0: 2, s1: 8, tint: 0xfff0b0 });
        break;
      }
      case 'end':
        this.finish(e.win);
        break;
    }
  }

  private centerText(s: string, color: string) {
    const t = txt(this, W / 2, 250, s, 64, color, { weight: '900', sw: 10, shadow: true }).setDepth(940);
    t.setScale(0.4).setAlpha(0);
    this.tweens.add({ targets: t, scale: 1, alpha: 1, duration: 220, ease: 'Back.Out' });
    this.tweens.add({ targets: t, alpha: 0, y: 220, delay: 1100, duration: 350, onComplete: () => t.destroy() });
  }

  /** טבעת הדף מצוירת בקוד. flat - יחס הגובה לרוחב (1 = עיגול, קטן = טבעת על הקרקע) */
  private ring(wx: number, y: number, r0: number, r1: number, color: number, life: number, w: number, flat = 0.34) {
    if (this.rings.length > 24) return;
    const g = this.ringPool.pop() ?? this.add.graphics();
    g.setVisible(true).setDepth(flat < 0.5 ? 8 : 790);
    this.rings.push({ g, wx, y, r0, r1, life: 0, max: life, color, w, flat });
  }

  /** ענן אבק: כמה נשיפות fx_dust שמתפזרות לצדדים */
  private dustBurst(wx: number, y: number, n: number, k: number) {
    if (!this.onScreen(wx)) return;
    for (let i = 0; i < n; i++) {
      const dir = i % 2 === 0 ? 1 : -1;
      this.spawnFx('fx_dust', wx + dir * Math.random() * 20 * k, y - 6 - Math.random() * 14, { life: 0.55 + Math.random() * 0.25, s0: 0.35 * k, s1: (0.7 + Math.random() * 0.4) * k, vx: dir * (40 + Math.random() * 90) * k, vy: -10 - Math.random() * 25, flipX: dir < 0, a0: 0.85 });
    }
  }

  /** זוהר סביב הבוס לפני מתקפה מיוחדת */
  private bossGlow(boss: Ent, color: number) {
    const p = this.puppets.get(boss.id);
    const h = p?.h ?? 200;
    const y = yOf(boss) - h * 0.5;
    this.spawnFx('glow', boss.x, y, { life: 1.1, s0: 3, s1: 6.5, tint: color, a0: 0.75 });
    this.ring(boss.x, y, 30, h * 0.9, color, 0.7, 8, 1);
    this.ring(boss.x, yOf(boss), 20, h * 0.8, color, 0.6, 8, 0.32);
  }

  private spawnFx(key: string, wx: number, y: number, o: { life: number; s0?: number; s1?: number; vx?: number; vy?: number; g?: number; rot?: number; spin?: number; tint?: number; flipX?: boolean; a0?: number; screen?: boolean }) {
    if (this.fx.length > 140) return;
    const im = this.fxPool.pop() ?? this.add.image(0, 0, FRAMES.spark.tex, 'spark');
    setFrame(im, key);
    im.setVisible(true).setDepth(o.screen ? 1100 : 800).setAlpha(o.a0 ?? 1).setRotation(o.rot ?? 0);
    if (o.tint !== undefined) im.setTint(o.tint);
    else im.clearTint();
    im.setFlipX(!!o.flipX);
    const base = 1 / FRAMES[key].scale;
    this.fx.push({ im, wx, y, vx: o.vx ?? 0, vy: o.vy ?? 0, g: o.g ?? 0, life: 0, max: o.life, s0: o.s0 ?? 1, s1: o.s1 ?? o.s0 ?? 1, rot: o.spin ?? 0, a0: o.a0 ?? 1, base, screen: !!o.screen });
    void o.flipX;
  }

  private num(wx: number, y: number, s: string, tint: number, scale: number) {
    // לכל היותר 12 מספרים על המסך: הוותיקים דועכים ראשונים
    const over = this.nums.length - (MAX_NUMS - 1);
    for (let i = 0; i < over; i++) this.nums[i].life = Math.max(this.nums[i].life, 0.62);
    if (this.nums.length >= MAX_NUMS) {
      const old = this.nums.shift()!;
      old.bt.setVisible(false);
      this.numPool.push(old.bt);
    }
    const bt = this.numPool.pop() ?? this.add.bitmapText(0, 0, 'digits', '').setOrigin(0.5).setDepth(850);
    bt.setText(s).setTint(tint).setScale(scale).setVisible(true).setAlpha(1);
    this.nums.push({ bt, wx: wx + (Math.random() - 0.5) * 24, y, life: 0 });
  }

  private syncPuppets(dt: number) {
    const sim = this.sim;
    const h = sim.hero;
    // המצלמה עוקבת בעדינות אחרי נקודה בין הגיבור לקו החזית, בתוך גבולות השדה,
    // כך שההתנגשות תמיד נראית במלואה סביב מרכז המסך
    const focus = (h.x + sim.clashX()) / 2;
    let left = focus - V.w / 2;
    left = Math.min(left, h.x - V.w * 0.16);
    left = Math.max(left, h.x - V.w * 0.84);
    left = Phaser.Math.Clamp(left, 0, FIELD_W - V.w);
    const target = left + V.ex;
    this.camX += (target - this.camX) * (dt === 0 ? 1 : Math.min(1, dt * 3.2));
    this.scenery.setScroll(this.camX - V.ex);
    const g = this.hpG;
    g.clear();
    for (const e of sim.ents) {
      if (e.dead) continue;
      const p = this.puppets.get(e.id);
      if (!p) continue;
      const x = e.x - this.camX;
      const vis = x > -V.ex - 160 && x < W + V.ex + 160;
      p.setVisible(vis);
      if (!vis) continue;
      const y = yOf(e);
      p.setPosition(x, y);
      // סדר ציור לפי גובה על המסך; הגיבור תמיד מעל שאר החיילים
      p.setDepth(e.hero ? 700 : y);
      p.moving = e.moving;
      if (p.facing !== e.face) p.face(e.face);
      p.tick(dt);
      // נשיפות אבק קטנות ברגליים בזמן הליכה
      if (p.stepped && Math.random() < (p.big ? 0.6 : 0.22)) this.spawnFx('fx_dust', e.x - e.face * p.w * 0.2, y - 4, { life: 0.5, s0: p.big ? 0.3 : 0.18, s1: p.big ? 0.6 : 0.38, vx: -e.face * 30, vy: -12, flipX: e.face > 0, a0: 0.7 });
      if (e.invuln > 0) p.setAlpha(0.6 + Math.sin(this.time0 * 30) * 0.3);
      else if (p.alpha !== 1 && p.dying < 0) p.setAlpha(1);
      if (!e.boss && (e.hp < e.maxHp || e.hero)) {
        const bw = e.hero ? 74 : e.big ? 50 : 34;
        const bh = e.hero ? 8 : 5;
        const by = y - p.h - (p.floats ? 22 : 0) - (e.hero ? 10 : 6);
        g.fillStyle(0x2b1a10, 0.9).fillRect(x - bw / 2 - 1.5, by - 1.5, bw + 3, bh + 3);
        g.fillStyle(e.hero ? 0x4fd6ff : e.side === 0 ? 0x6fd04a : 0xe0342c, 1).fillRect(x - bw / 2, by, bw * Math.max(0, e.hp / e.maxHp), bh);
      }
    }
    // קריאת קרב - הילה מתחת לגיבור
    this.buffGlow.setAlpha(sim.buff > 0 ? 0.35 + Math.sin(this.time0 * 8) * 0.12 : 0).setPosition(h.x - this.camX, yOf(h) - 10);
    // טבעת זוהרת מתחת לרגלי הגיבור
    this.heroRing.setPosition(h.x - this.camX, yOf(h) - 2).setAlpha(0.6 + Math.sin(this.time0 * 4) * 0.25);
    // כפתורים נעשים שקופים מעט כשיש חיילים מאחוריהם
    for (const b of this.hudBtns) {
      let covered = false;
      for (const e of sim.ents) {
        if (e.dead) continue;
        const ex = e.x - this.camX;
        if (ex > b.x - 64 && ex < b.x + 64 && yOf(e) > b.y - 118) {
          covered = true;
          break;
        }
      }
      b.c.setAlpha(covered ? 0.62 : 1);
    }
    for (let i = this.dying.length - 1; i >= 0; i--) {
      const d = this.dying[i];
      d.p.x = d.wx - this.camX;
      if (d.p.tick(dt)) {
        if (this.onScreen(d.wx)) this.spawnFx('fx_dust', d.wx, d.p.y - 10, { life: 0.45, s0: 0.4, s1: d.p.big ? 1.6 : 0.9, vy: -24, a0: 0.8 });
        d.p.setVisible(false).setActive(false);
        this.pool.push(d.p);
        this.dying.splice(i, 1);
      }
    }
  }

  private tickFx(dt: number) {
    for (const [id, a] of this.dmgAcc) {
      if (this.time0 - a.t < 0.25 && !this.ended) continue;
      this.dmgAcc.delete(id);
      // פגיעה רגילה קטנה; פגיעה חזקה או של הגיבור - גדולה וצהובה
      if (this.onScreen(a.e.x)) this.num(a.e.x, yOf(a.e) - a.h, String(a.sum), a.e.side === 0 ? 0xff6a55 : a.big ? 0xffd23e : 0xffffff, a.e.side === 1 && a.big ? 0.74 : a.e.hero ? 0.6 : 0.44);
    }
    for (let i = this.fx.length - 1; i >= 0; i--) {
      const f = this.fx[i];
      f.life += dt;
      const k = f.life / f.max;
      if (k >= 1) {
        f.im.setVisible(false);
        this.fxPool.push(f.im);
        this.fx.splice(i, 1);
        continue;
      }
      f.vy += f.g * dt;
      f.wx += f.vx * dt;
      f.y += f.vy * dt;
      f.im.setPosition(f.screen ? f.wx : f.wx - this.camX, f.y);
      f.im.setScale(f.base * (f.s0 + (f.s1 - f.s0) * k));
      f.im.rotation += f.rot * dt;
      f.im.setAlpha(f.a0 * (k < 0.5 ? 1 : 2 - 2 * k));
    }
    for (let i = this.projs.length - 1; i >= 0; i--) {
      const p = this.projs[i];
      p.t += dt;
      const k = p.t / p.dur;
      if (k >= 1) {
        if (p.dust) this.dustBurst(p.x1, p.y1 + 30, 2, 0.6);
        p.im.setVisible(false);
        this.projPool.push(p.im);
        this.projs.splice(i, 1);
        continue;
      }
      const x = p.x0 + (p.x1 - p.x0) * k;
      const y = p.y0 + (p.y1 - p.y0) * k - p.arc * 4 * k * (1 - k);
      const dy = (p.y1 - p.y0) / p.dur - (p.arc * 4 * (1 - 2 * k)) / p.dur;
      const dx = (p.x1 - p.x0) / p.dur;
      p.im.setPosition(x - this.camX, y);
      // הציור פונה ימינה; קליע שעף שמאלה מוצג הפוך ומסובב לאורך הקשת
      p.im.rotation = dx < 0 ? Math.atan2(-dy, -dx) : Math.atan2(dy, dx);
      if (p.trail) {
        p.trailT -= dt;
        if (p.trailT <= 0) {
          p.trailT = 0.018;
          this.spawnFx('fx_bolt', x, y, { life: 0.22, s0: p.im.scaleX, s1: p.im.scaleX * 0.9, rot: p.im.rotation, flipX: dx < 0, a0: 0.35, tint: 0xbfe8ff });
        }
      }
    }
    for (let i = this.nums.length - 1; i >= 0; i--) {
      const n = this.nums[i];
      n.life += dt;
      if (n.life > 0.85) {
        n.bt.setVisible(false);
        this.numPool.push(n.bt);
        this.nums.splice(i, 1);
        continue;
      }
      n.bt.setPosition(n.wx - this.camX, n.y - n.life * 64);
      n.bt.setAlpha(n.life < 0.6 ? 1 : Math.max(0, 1 - (n.life - 0.6) / 0.25));
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life += dt;
      const k = r.life / r.max;
      r.g.clear();
      if (k >= 1) {
        r.g.setVisible(false);
        this.ringPool.push(r.g);
        this.rings.splice(i, 1);
        continue;
      }
      const e = 1 - (1 - k) * (1 - k);
      const rad = r.r0 + (r.r1 - r.r0) * e;
      const x = r.wx - this.camX;
      r.g.lineStyle(r.w * (1 - k * 0.7) + 6, r.color, 0.22 * (1 - k));
      r.g.strokeEllipse(x, r.y, rad * 2, rad * 2 * r.flat);
      r.g.lineStyle(r.w * (1 - k * 0.7), r.color, 0.9 * (1 - k));
      r.g.strokeEllipse(x, r.y, rad * 2, rad * 2 * r.flat);
    }
    for (let i = this.tele.length - 1; i >= 0; i--) {
      const t = this.tele[i];
      t.t += dt;
      if (t.t >= t.dur) {
        t.im.destroy();
        this.tele.splice(i, 1);
        continue;
      }
      const k = t.t / t.dur;
      t.im.setPosition(t.wx - this.camX, (Y0 + Y1) / 2 + 6);
      t.im.setScale(((t.r / 48) * (0.4 + 0.6 * k)) / 2, (2.4 * (0.4 + 0.6 * k)) / 2);
      t.im.setAlpha(0.35 + 0.5 * Math.abs(Math.sin(t.t * 14)));
    }
  }

  private updateHud() {
    const sim = this.sim;
    const h = sim.hero;
    this.heroBar.set(h.hp / h.maxHp, `${fmt(Math.max(0, h.hp))}/${fmt(h.maxHp)}`);
    setT(this.waveT, `גל ${Math.max(1, sim.wave)}/${sim.totalWaves}`);
    this.allyT.setText(`${sim.alive(0)}/${this.totalAllies}`);
    this.enemyT.setText(`${Math.max(0, this.totalEnemies + sim.extra - sim.kills)}/${this.totalEnemies + sim.extra}`);
    this.potT.setText(String(sim.potions));
    if (this.bossBar && sim.bossEnt) this.bossBar.set(sim.bossEnt.hp / sim.bossEnt.maxHp);
    const g = this.cdG;
    g.clear();
    const [wx, wy] = this.waveRing;
    const wp = Math.min(1, Math.max(1, sim.wave) / sim.totalWaves);
    g.lineStyle(7, 0x2b1a10, 1).strokeCircle(wx, wy, 13);
    g.lineStyle(4, 0x4a2c14, 1).strokeCircle(wx, wy, 13);
    g.lineStyle(4, this.lv.boss ? 0xff6a55 : 0xffc93a, 1);
    g.beginPath();
    g.arc(wx, wy, 13, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * wp, false);
    g.strokePath();
    for (let i = 0; i < 3; i++) {
      const cd = sim.skillCd[i];
      const [x, y] = this.skillPos[i];
      if (cd > 0) {
        g.fillStyle(0x1c1008, 0.72);
        g.slice(x, y, 32, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (cd / SKILL_CD[i]), false);
        g.fillPath();
        this.cdT[i].setText(String(Math.ceil(cd)));
      } else this.cdT[i].setText('');
      // טבעת טעינה
      g.lineStyle(5, cd > 0 ? 0x7a6a55 : 0xfff3b0, cd > 0 ? 0.9 : 0.0);
      g.beginPath();
      g.arc(x, y, 42, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - cd / SKILL_CD[i]), false);
      g.strokePath();
    }
  }

  // ---------- סיום ----------
  private heroDown() {
    this.moveL = this.moveR = false;
    const s = G.save;
    audio.play('defeat');
    this.cameras.main.shake(300, 0.01);
    if (this.sim.revived || s.gems < REVIVE_COST) {
      this.sim.giveUp();
      return;
    }
    this.paused = true;
    const m: Modal = modal(this, 520, 360, 'הגיבור נפל!', undefined, false);
    m.c.add(txt(this, 0, -40, 'להחיות את הגיבור ולהמשיך בקרב?', 24, C.ink, { weight: '700' }));
    m.c.add(
      button(this, 125, 70, 220, 84, 'החייה', 'green', () => {
        s.gems -= REVIVE_COST;
        persist();
        m.close();
        this.paused = false;
        this.sim.revive();
      }, { size: 30, sub: String(REVIVE_COST), subIcon: 'gem', subSize: 20 }),
    );
    m.c.add(
      button(this, -125, 70, 220, 84, 'ותר', 'grey', () => {
        m.close();
        this.paused = false;
        this.sim.giveUp();
      }, { size: 32 }),
    );
  }

  private finish(win: boolean) {
    if (this.ended) return;
    this.ended = true;
    const s = G.save;
    const before = UNIT_IDS.filter((id) => isUnlocked(s, id));
    const o = this.sim.outcome();
    let sum: BattleSummary;
    if (this.mode === 'daily' && this.challenge) sum = applyChallenge(s, this.challenge, o, this.sim.time);
    else if (this.mode === 'hard') sum = applyHardBattle(s, this.level, o);
    else sum = applyBattle(s, this.level, o);
    persist();
    const newUnits = UNIT_IDS.filter((id) => isUnlocked(s, id) && !before.includes(id));
    const retreated = this.sim.hero.hp > 0;
    this.time.delayedCall(win ? 700 : 500, () =>
      showResult(this, { mode: this.mode, level: this.level, levelName: this.lv.name, sum, newUnits, retreated, modifier: this.challenge?.modifier, time: this.sim.time, day: this.challenge?.day }, (k, x, y, opt) => this.spawnFx(k, x, y, opt)),
    );
  }
}
