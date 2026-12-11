// רקע הקרב: ציור האזור, מיושר כך שקו הקרקע שלו נמצא בדיוק בקו שעליו הולכות הדמויות.
// פרלקסה עדינה (4% מתנועת המצלמה) וחלקיקי אווירה לכל אזור.
import Phaser from 'phaser';
import { V, W, H } from '../core';
import { img } from '../art/svg';
import { bgInfo, groundYOf, REGION_BG } from '../art/sprites';
import { FIELD_W } from '../game/sim';

/** כמה הרקע זז ביחס לתנועת המצלמה */
const PARALLAX = 0.04;

interface Mote {
  im: Phaser.GameObjects.Image;
  x: number;
  y: number;
  vx: number;
  vy: number;
  ph: number;
  a: number;
}

export class Scenery {
  private bg: Phaser.GameObjects.Image[] = [];
  private baseX = 0;
  private objs: Phaser.GameObjects.GameObject[] = [];
  private motes: Mote[] = [];
  private region: number;

  /** groundLine - הקו (ביחידות מסך) שעליו עומדות רגלי הדמויות */
  constructor(scene: Phaser.Scene, region: number, boss: boolean, groundLine: number) {
    this.region = region;
    const before = new Set(scene.children.list);
    const b = bgInfo(region);
    const key = REGION_BG[region] ?? REGION_BG[0];
    const travel = Math.max(0, FIELD_W - V.w) * PARALLAX;
    const gy = groundYOf(region);
    // מכסה את רוחב המסך כולל טווח הפרלקסה, וגם את החלק העליון של המסך
    let s = Math.max((V.w + travel + 8) / b.w, H / b.h);
    s = Math.max(s, (groundLine + 4) / (gy * b.h));
    const top = groundLine - gy * b.h * s;
    const dispH = b.h * s;
    this.baseX = -V.ex - 4;
    this.bg.push(scene.add.image(this.baseX, top, key).setOrigin(0, 0).setScale(s));
    // מתחת לתמונה: המשך הקרקע כהשתקפות, כדי שתמיד תכסה עד תחתית המסך
    const bottom = top + dispH;
    if (bottom < H + 4) this.bg.push(scene.add.image(this.baseX, bottom, key).setOrigin(0, 0).setScale(s).setFlipY(true));
    if (boss) for (const im of this.bg) im.setTint(0xffd8cc);
    // הצללה בתחתית (מאחורי כפתורי השליטה), ובקרב בוס גם שמיים מאיימים - הדרגה חלקה
    const shade = (y: number, h: number, color: number, a: number, down: boolean) => {
      const im = scene.add.image(-V.ex - 4, y, vgrad(scene)).setOrigin(0, 0).setDisplaySize(V.w + 8, h).setTint(color).setAlpha(a);
      if (!down) im.setFlipY(true);
    };
    shade(560, H - 560 + 2, 0x140a04, 0.38, true);
    if (boss) shade(0, 280, 0x3a0612, 0.4, false);
    this.objs = scene.children.list.filter((o) => !before.has(o));
    for (const o of this.objs) (o as unknown as { setDepth(d: number): void }).setDepth(-10);
    this.makeMotes(scene);
    this.setScroll(0);
  }

  /** חלקיקי אווירה: אבקנים, גחליליות, שלג, גיצים, חול נישא ברוח */
  private makeMotes(scene: Phaser.Scene) {
    const r = this.region;
    const n = [24, 26, 64, 36, 44][r] ?? 20;
    const tint = [0xfff3a0, 0xc8ff70, 0xffffff, 0xff8a2a, 0xf2d6a0][r] ?? 0xffffff;
    for (let i = 0; i < n; i++) {
      const sand = r === 4;
      const im = img(scene, 0, 0, sand ? 'px' : 'glow', 1).setTint(tint);
      if (sand) im.setScale((10 + Math.random() * 30) / 8, (1.2 + Math.random() * 1.6) / 8);
      else {
        const s = r === 2 ? 0.07 + Math.random() * 0.1 : r === 1 ? 0.13 + Math.random() * 0.08 : r === 3 ? 0.06 + Math.random() * 0.07 : 0.06 + Math.random() * 0.06;
        im.setScale(s * im.scaleX);
      }
      if (r === 1 || r === 3) im.setBlendMode(Phaser.BlendModes.ADD);
      // שלג, גיצים וחול לפני הדמויות (מתחת לממשק), אבקנים וגחליליות מאחוריהן
      im.setDepth(r >= 2 ? 760 : -5);
      const m: Mote = { im, x: -V.ex + Math.random() * V.w, y: Math.random() * H, vx: 0, vy: 0, ph: Math.random() * 10, a: 0.5 + Math.random() * 0.5 };
      if (r === 0) {
        m.vx = 8 + Math.random() * 14;
        m.vy = -4 - Math.random() * 6;
        m.y = 160 + Math.random() * 420;
      } else if (r === 1) {
        m.y = 200 + Math.random() * 380;
      } else if (r === 2) {
        m.vx = -10 - Math.random() * 20;
        m.vy = 30 + Math.random() * 50;
        m.a = 0.55 + Math.random() * 0.45;
      } else if (r === 3) {
        m.vx = -6 + Math.random() * 12;
        m.vy = -30 - Math.random() * 40;
      } else {
        m.vx = -260 - Math.random() * 220;
        m.vy = 6 + Math.random() * 10;
        m.y = 120 + Math.random() * 520;
        m.a = 0.22 + Math.random() * 0.3;
      }
      this.motes.push(m);
      this.objs.push(im);
    }
  }

  destroy() {
    for (const o of this.objs) o.destroy();
    this.objs = [];
    this.motes = [];
    this.bg = [];
  }

  /** x - הקצה השמאלי של המצלמה בשדה הקרב */
  setScroll(x: number) {
    const off = x * PARALLAX;
    for (const im of this.bg) im.x = this.baseX - off;
  }

  tick(dt: number) {
    const L = -V.ex - 20;
    const Rr = W + V.ex + 20;
    const r = this.region;
    for (const m of this.motes) {
      m.ph += dt;
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      let a = m.a;
      if (r === 0) {
        m.y += Math.sin(m.ph * 1.7) * 12 * dt;
        if (m.x > Rr || m.y < 120) {
          m.x = L;
          m.y = 200 + Math.random() * 380;
        }
      } else if (r === 1) {
        // גחליליות: משוטטות ומהבהבות
        m.x += Math.sin(m.ph * 0.9) * 18 * dt;
        m.y += Math.cos(m.ph * 1.3) * 14 * dt;
        a = m.a * (0.3 + 0.7 * Math.max(0, Math.sin(m.ph * 2.2)));
      } else if (r === 2) {
        m.x += Math.sin(m.ph * 1.5) * 16 * dt;
        if (m.y > H + 10) {
          m.y = -10;
          m.x = L + Math.random() * (Rr - L);
        }
        if (m.x < L) m.x = Rr;
      } else if (r === 3) {
        a = m.a * (0.6 + 0.4 * Math.sin(m.ph * 6));
        if (m.y < 80) {
          m.y = 520 + Math.random() * 200;
          m.x = L + Math.random() * (Rr - L);
        }
      } else if (m.x < L) {
        m.x = Rr + Math.random() * 200;
        m.y = 120 + Math.random() * 520;
      }
      m.im.setPosition(m.x, m.y).setAlpha(a);
    }
  }
}

/** טקסטורת הדרגה אנכית (שקוף למעלה, אטום למטה) */
function vgrad(scene: Phaser.Scene): string {
  const key = 'vgrad';
  if (!scene.textures.exists(key)) {
    const c = document.createElement('canvas');
    c.width = 4;
    c.height = 256;
    const ctx = c.getContext('2d')!;
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(1, 'rgba(255,255,255,1)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 4, 256);
    scene.textures.addCanvas(key, c);
  }
  return key;
}

/**
 * רקע לתפריטים ולמחנה: ציור האזור מטושטש ומוחשך, עם זוהר חם מאחורי התוכן.
 * soft - טשטוש עדין (למחנה); אחרת טשטוש חזק.
 */
export function backdrop(scene: Phaser.Scene, region: number, soft = false, glow = true) {
  const key = `${soft ? 'bgs' : 'bgb'}_${Phaser.Math.Clamp(region, 0, REGION_BG.length - 1)}`;
  const tex = scene.textures.get(key).getSourceImage() as HTMLCanvasElement;
  const s = Math.max((V.w + 8) / tex.width, (H + 8) / tex.height);
  scene.add.image(W / 2, H / 2, key).setScale(s).setDepth(-20);
  if (glow) {
    const gl = img(scene, W / 2, H * 0.52, 'glow', 1).setTint(0xffd27a).setAlpha(0.22).setDepth(-19);
    gl.setScale(gl.scaleX * 20, gl.scaleY * 13);
    scene.tweens.add({ targets: gl, alpha: 0.14, duration: 2600, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
  }
}
