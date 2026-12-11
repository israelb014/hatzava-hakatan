// דמות מצוירת: תמונה אחת, וכל התנועה נוצרת בקוד -
// הליכה מקפצת ומתנדנדת, נשימה בעמידה, הישענות לאחור ונגיחה בתקיפה, רתיעה בירי,
// הבהוב לבן ורתיעה בפגיעה, נפילה ודעיכה במוות, ריחוף לרוחות וכניסה דרמטית לבוסים.
import Phaser from 'phaser';
import { charKey, charScale, flipFor, isBoss, isFloating, SPRITES, MAX_UPSCALE } from './sprites';
import { img, FRAMES } from './svg';

export type AttackStyle = 'melee' | 'smash' | 'shoot' | 'cast';

const STYLE: Record<string, AttackStyle> = {
  archer: 'shoot',
  sniper: 'shoot',
  darcher: 'shoot',
  mage: 'cast',
  healer: 'cast',
  shaman: 'cast',
  drummer: 'cast',
  giant: 'smash',
  brute: 'smash',
  golem: 'smash',
  icegiant: 'smash',
  impking: 'smash',
  lord: 'melee',
  spirit: 'cast',
  sultan: 'cast',
};
/** כמה זמן אחרי תחילת התקיפה הפגיעה עצמה (כמו במנוע הקרב) */
const HIT_AT = { normal: 0.16, boss: 0.35 };

const ease = (x: number) => x * x * (3 - 2 * x);
const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);

export class Actor extends Phaser.GameObjects.Container {
  kind = '';
  key = '';
  style: AttackStyle = 'melee';
  /** גובה הדמות המוצגת ביחידות עיצוב */
  h = 0;
  w = 0;
  baseScale = 1;
  big = false;
  boss = false;
  floats = false;
  moving = false;
  /** מהירות התנועה (משפיעה על קצב ההליכה) */
  speed = 70;
  dying = -1;
  facing: 1 | -1 = 1;
  /** true בפריים שבו רגל נוחתת בקרקע (לאבק) */
  stepped = false;
  private spr: Phaser.GameObjects.Image;
  private shadow: Phaser.GameObjects.Image;
  private ring: Phaser.GameObjects.Graphics;
  private ringColor = -1;
  private t = Math.random() * 10;
  private walkPh = Math.random() * 6;
  private atk = -1;
  private atkDur = 0.36;
  private flashT = 0;
  private flashCd = 0;
  private knock = 0;
  private enter = -1;
  private sx = 1;

  constructor(scene: Phaser.Scene, kind: string) {
    super(scene, 0, 0);
    this.shadow = img(scene, 0, 0, 'shadow', 1);
    this.ring = scene.add.graphics();
    this.spr = scene.add.image(0, 0, charKey(kind));
    this.add([this.shadow, this.ring, this.spr]);
    this.setChar(kind);
    scene.add.existing(this);
  }

  /** מחליף דמות. k - הכפלת הגודל (1 = הגודל בקרב) */
  setChar(kind: string, k = 1): this {
    this.kind = kind;
    this.key = charKey(kind);
    const sp = SPRITES[this.key];
    this.spr.setTexture(this.key);
    this.spr.clearTint();
    this.boss = isBoss(kind);
    this.floats = isFloating(kind);
    this.big = this.boss || kind === 'giant' || kind === 'brute' || kind === 'golem';
    this.style = STYLE[kind] ?? 'melee';
    // נקודת הציר ברגליים (שולי התמונה שקופים 2 פיקסלים)
    this.spr.setOrigin(0.5, (sp.h - 2) / sp.h);
    this.applyScale(charScale(kind, k));
    this.ring.setAlpha(1);
    this.atk = -1;
    this.dying = -1;
    this.flashT = 0;
    this.flashCd = 0;
    this.knock = 0;
    this.enter = -1;
    this.atkDur = this.boss ? HIT_AT.boss / 0.45 : HIT_AT.normal / 0.45;
    this.setAlpha(1);
    this.spr.setAlpha(1);
    this.spr.rotation = 0;
    this.spr.setPosition(0, 0);
    this.ring.clear();
    this.ringColor = -1;
    this.face(1);
    this.pose(0);
    return this;
  }

  /** קנה מידה שבו הדמות נכנסת בגובה px (ולכל היותר ברוחב maxW), עד פי 1.3 מהגודל המקורי */
  fit(px: number, maxW = Infinity): this {
    const sp = SPRITES[this.key];
    this.applyScale(Math.min(MAX_UPSCALE, px / sp.h, maxW / sp.w));
    this.pose(0);
    return this;
  }

  private applyScale(sx: number) {
    const sp = SPRITES[this.key];
    this.sx = sx;
    this.baseScale = sx;
    this.h = sp.h * sx;
    this.w = sp.w * sx;
    const shW = Math.min(this.w * 0.62, this.h * 0.75);
    const k0 = shW / 44 / FRAMES.shadow.scale;
    this.shadow.setScale(k0, k0 * 0.9).setAlpha(this.floats ? 0.5 : 0.85);
  }

  /** טבעת צבעונית רכה מתחת לדמות (מתופף, אביר מגן) */
  setRing(color: number, rx: number) {
    if (this.ringColor === color) return;
    this.ringColor = color;
    const g = this.ring;
    g.clear();
    const ry = rx * 0.3;
    for (let i = 4; i >= 1; i--) {
      g.fillStyle(color, 0.05 * i);
      g.fillEllipse(0, 0, rx * 2 * (0.5 + i * 0.12), ry * 2 * (0.5 + i * 0.12));
    }
    g.lineStyle(2, color, 0.5);
    g.strokeEllipse(0, 0, rx * 1.6, ry * 1.6);
  }

  face(dir: number) {
    this.facing = dir >= 0 ? 1 : -1;
    this.spr.setFlipX(flipFor(this.key, this.facing));
  }

  attack() {
    this.atk = 0;
  }

  /** כניסה של בוס: נוחת מלמעלה עם זוהר */
  entrance() {
    this.enter = 0;
  }

  flash() {
    // לא מהבהבים ברצף - אחרת דמות שסופגת הרבה מכות נשארת לבנה
    if (this.flashCd > 0 || this.dying >= 0) return;
    this.flashT = 0.08;
    this.flashCd = this.boss ? 0.45 : this.big ? 0.3 : 0.18;
    this.knock = this.big ? 2.5 : 6;
    this.spr.setTintFill(0xffffff);
  }

  die() {
    this.dying = 0;
    this.spr.clearTint();
  }

  /** מחזיר true כשאנימציית המוות הסתיימה */
  tick(dt: number): boolean {
    this.t += dt;
    this.stepped = false;
    if (this.flashCd > 0) this.flashCd -= dt;
    if (this.flashT > 0) {
      this.flashT -= dt;
      if (this.flashT <= 0) this.spr.clearTint();
    }
    if (this.dying >= 0) {
      this.dying += dt / 0.6;
      const k = Math.min(1, this.dying);
      const e = ease(k);
      // נופל לאחור, שוקע מעט ודועך
      this.spr.rotation = -this.facing * e * (this.big ? 0.9 : 1.35);
      this.spr.y = e * this.h * 0.08;
      this.spr.x = -this.facing * e * 10;
      this.spr.setAlpha(1 - k * k);
      this.shadow.setAlpha(0.85 * (1 - k));
      this.ring.setAlpha(1 - k);
      return this.dying >= 1;
    }
    if (this.atk >= 0) {
      this.atk += dt / (this.style === 'shoot' ? 0.3 : this.style === 'cast' ? 0.45 : this.atkDur);
      if (this.atk >= 1) this.atk = -1;
    }
    if (this.knock > 0) this.knock = Math.max(0, this.knock - dt * 40);
    this.pose(dt);
    return false;
  }

  private pose(dt: number) {
    const f = this.facing;
    const s = this.sx;
    let x = -f * this.knock;
    let y = 0;
    let rot = 0;
    let scx = 1;
    let scy = 1;
    // עמידה: נשימה איטית
    const breath = 0.015 * (1 + Math.sin(this.t * 2.3));
    scy += breath;
    scx -= breath * 0.4;
    if (this.floats) {
      y = -16 + Math.sin(this.t * 2.1) * 6;
      rot = Math.sin(this.t * 1.4) * 0.04;
      this.shadow.setScale(this.shadow.scaleX, this.shadow.scaleX * (0.85 + Math.sin(this.t * 2.1) * 0.08));
    } else if (this.moving) {
      // הליכה: קפיצה קטנה והטיה, בקצב לפי המהירות
      const prev = this.walkPh;
      this.walkPh += dt * (6 + this.speed * 0.07) * (this.big ? 0.8 : 1);
      if (Math.floor(prev / Math.PI) !== Math.floor(this.walkPh / Math.PI)) this.stepped = true;
      const sn = Math.sin(this.walkPh);
      y = -Math.abs(sn) * (this.big ? 5 : 4.5);
      rot = sn * (this.big ? 0.04 : 0.07);
      scy += Math.abs(sn) * 0.02;
    } else if (this.boss) {
      rot = Math.sin(this.t * 1.3) * 0.035;
    } else {
      rot = Math.sin(this.t * 1.6) * 0.012;
    }
    if (this.atk >= 0) {
      const a = this.atk;
      switch (this.style) {
        case 'melee':
        case 'smash': {
          // הישענות לאחור, נגיחה קדימה עם מעיכה בזמן הפגיעה, וחזרה
          const big = this.style === 'smash' ? 1.3 : 1;
          if (a < 0.35) {
            const k = ease(a / 0.35);
            rot += -f * 0.14 * big * k;
            x += -f * 5 * k;
            scy += 0.04 * k;
            scx -= 0.03 * k;
          } else if (a < 0.55) {
            const k = ease((a - 0.35) / 0.2);
            rot += f * Phaser.Math.Linear(-0.14, 0.12, k) * big;
            x += f * Phaser.Math.Linear(-5, 14, k);
            scx += 0.12 * k;
            scy -= 0.1 * k;
          } else {
            const k = ease((a - 0.55) / 0.45);
            rot += f * 0.12 * big * (1 - k);
            x += f * 14 * (1 - k);
            scx += 0.12 * (1 - k);
            scy -= 0.1 * (1 - k);
          }
          break;
        }
        case 'shoot': {
          // רתיעה קצרה
          const k = a < 0.2 ? ease(a / 0.2) : 1 - ease((a - 0.2) / 0.8);
          x += -f * 6 * k;
          rot += -f * 0.06 * k;
          break;
        }
        case 'cast': {
          const k = Math.sin(a * Math.PI);
          y -= 6 * k;
          scy += 0.05 * k;
          scx -= 0.02 * k;
          rot += f * 0.05 * k;
          break;
        }
      }
    }
    let alpha = 1;
    if (this.enter >= 0) {
      this.enter += dt / 0.9;
      const k = clamp01(this.enter);
      const drop = 1 - Phaser.Math.Easing.Bounce.Out(k);
      y -= drop * 160;
      alpha = clamp01(k * 3);
      scx *= 0.7 + 0.3 * Phaser.Math.Easing.Back.Out(k);
      scy *= 0.7 + 0.3 * Phaser.Math.Easing.Back.Out(k);
      if (this.enter >= 1) this.enter = -1;
    }
    this.spr.setPosition(x, y);
    this.spr.rotation = rot;
    this.spr.setScale(s * scx, s * scy);
    this.spr.setAlpha(alpha);
  }

  /** נקודת היציאה של קליע (הנשק), יחסית לרגליים */
  muzzle(): [number, number] {
    const up = this.style === 'cast' ? 0.72 : 0.55;
    return [this.facing * this.w * 0.36, -this.h * up + (this.floats ? -16 : 0)];
  }
}
