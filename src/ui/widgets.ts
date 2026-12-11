// רכיבי ממשק משותפים
import Phaser from 'phaser';
import { FRAMES, img } from '../art/svg';
import { G, W, H, VERSION, fmt, L, R } from '../core';
import { audio } from '../audio';
import { xpToNext } from '../game/economy';
import { HERO_NAME, MAX_HERO_LEVEL } from '../game/data';

const RLE = '‫';
const PDF = '‬';
const HEB = /[֐-׿]/;
export const heb = (s: string) => (HEB.test(s) ? RLE + s + PDF : s);

export const C = {
  ink: '#3a2415',
  cream: '#fff6dc',
  gold: '#ffd23e',
  blue: '#7fd4ff',
  green: '#8ff06a',
  red: '#ff6a55',
  brown: '#5c3a1c',
};

export interface TxtOpts {
  stroke?: string | false;
  sw?: number;
  weight?: string;
  ox?: number;
  oy?: number;
  wrap?: number;
  align?: 'right' | 'center' | 'left';
  shadow?: boolean;
}

export function txt(scene: Phaser.Scene, x: number, y: number, s: string, size: number, color: string = C.cream, o: TxtOpts = {}): Phaser.GameObjects.Text {
  // קו מתאר כהה רק לטקסט בהיר
  const n = parseInt(color.slice(1), 16);
  const light = ((n >> 16) & 255) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11 > 150;
  const stroke = o.stroke === false ? undefined : (o.stroke ?? (light ? C.ink : undefined));
  const style: Phaser.Types.GameObjects.Text.TextStyle = {
    fontFamily: 'Rubik, Arial, sans-serif',
    fontSize: size + 'px',
    fontStyle: o.weight ?? '700',
    color,
    padding: { x: 6, y: 5 },
    align: o.align ?? 'center',
    resolution: 2,
  };
  if (stroke) {
    style.stroke = stroke;
    style.strokeThickness = o.sw ?? Math.max(3, Math.round(size * 0.16));
  }
  if (o.wrap) {
    style.wordWrap = {
      width: o.wrap,
      callback: (text: string, t: Phaser.GameObjects.Text) => {
        const ctx = t.context;
        const out: string[] = [];
        for (const para of text.split('\n')) {
          let line = '';
          for (const word of para.split(' ')) {
            const test = line ? line + ' ' + word : word;
            if (line && ctx.measureText(test).width > o.wrap!) {
              out.push(heb(line));
              line = word;
            } else line = test;
          }
          out.push(heb(line));
        }
        return out;
      },
    };
  }
  const t = scene.add.text(x, y, o.wrap ? s : heb(s), style);
  t.setOrigin(o.ox ?? 0.5, o.oy ?? 0.5);
  if (o.wrap) t.setData('wrap', true);
  if (o.shadow) t.setShadow(0, 3, 'rgba(0,0,0,0.45)', 0, true, true);
  return t;
}

export function setT(t: Phaser.GameObjects.Text, s: string) {
  t.setText(t.getData('wrap') ? s : heb(s));
}

export function nine(scene: Phaser.Scene, x: number, y: number, key: string, w: number, h: number, sl = 24, stp?: number, sb?: number): Phaser.GameObjects.NineSlice {
  const f = FRAMES[key];
  const k = f.scale;
  const o = scene.add.nineslice(x, y, f.tex, key, w * k, h * k, sl * k, sl * k, (stp ?? sl) * k, (sb ?? stp ?? sl) * k);
  o.setScale(1 / k);
  o.setData('k', k);
  return o;
}

export interface Btn extends Phaser.GameObjects.Container {
  label: Phaser.GameObjects.Text;
  setLabel(s: string): void;
  setEnabled(on: boolean): void;
  /** מעדכן את שורת המחיר (אייקון ומספר זה לצד זה) */
  setPrice(items: PriceItem[] | string): void;
  enabled: boolean;
}

export interface PriceItem {
  icon?: string;
  text: string;
  color?: string;
}

export interface PriceRow extends Phaser.GameObjects.Container {
  set(items: PriceItem[]): void;
}

/**
 * שורת מחיר: אייקון ומספר זה לצד זה עם רווח קבוע, משמאל לימין, ממורכזת.
 * המספר אף פעם לא נחתך ולא מכוסה באייקון; אם השורה רחבה מדי היא מתכווצת.
 */
export function priceRow(scene: Phaser.Scene, x: number, y: number, size: number, maxW: number, items: PriceItem[] = []): PriceRow {
  const c = scene.add.container(x, y) as PriceRow;
  c.set = (list: PriceItem[]) => {
    c.removeAll(true);
    const parts: { o: Phaser.GameObjects.Image | Phaser.GameObjects.Text; w: number; pad: number }[] = [];
    list.forEach((it, i) => {
      if (i > 0) parts.push({ o: null as never, w: size * 0.55, pad: 0 });
      if (it.icon) {
        const ic = img(scene, 0, 0, it.icon, (size * 1.12) / 44);
        c.add(ic);
        parts.push({ o: ic, w: size * 1.12, pad: 0 });
        parts.push({ o: null as never, w: size * 0.22, pad: 0 });
      }
      const t = txt(scene, 0, 0, it.text, size, it.color ?? C.cream, { weight: '900', ox: 0 });
      c.add(t);
      parts.push({ o: t, w: t.width - 12, pad: 6 });
    });
    const total = parts.reduce((a, p) => a + p.w, 0);
    let px = -total / 2;
    for (const p of parts) {
      if (p.o) p.o.x = p.o instanceof Phaser.GameObjects.Text ? px - p.pad : px + p.w / 2;
      px += p.w;
    }
    c.setScale(total > maxW ? maxW / total : 1);
  };
  c.set(items);
  return c;
}

export interface BtnOpts {
  size?: number;
  price?: PriceItem[];
  icon?: string;
  sub?: string;
  subIcon?: string;
  subSize?: number;
  onDisabled?: () => void;
  silent?: boolean;
  glow?: boolean;
}

/** מוסיף התנהגות לחיצה עם אנימציה */
export function pressable(scene: Phaser.Scene, c: Phaser.GameObjects.Container, w: number, h: number, cb: () => void, isEnabled: () => boolean = () => true, onDisabled?: () => void, silent = false) {
  c.setSize(w, h);
  c.setInteractive({ useHandCursor: true });
  const sx = c.scaleX;
  const sy = c.scaleY;
  let down = false;
  let y0 = c.y;
  // לחיצה: הכפתור שוקע מעט ונמעך, ובשחרור קופץ חזרה
  const up = () => {
    down = false;
    scene.tweens.killTweensOf(c);
    scene.tweens.add({ targets: c, scaleX: sx, scaleY: sy, y: y0, duration: 140, ease: 'Back.Out' });
  };
  c.on('pointerdown', () => {
    if (!down) y0 = c.y;
    down = true;
    scene.tweens.killTweensOf(c);
    scene.tweens.add({ targets: c, scaleX: sx * 0.95, scaleY: sy * 0.91, y: y0 + 3, duration: 70, ease: 'Quad.Out' });
  });
  c.on('pointerout', () => down && up());
  c.on('pointerup', (p: Phaser.Input.Pointer) => {
    if (!down) return;
    up();
    if (p.getDistance() > 24) return;
    if (!isEnabled()) {
      audio.play('error');
      onDisabled?.();
      return;
    }
    if (!silent) audio.play('click');
    cb();
  });
}

export function button(scene: Phaser.Scene, x: number, y: number, w: number, h: number, label: string, color: string, cb: () => void, o: BtnOpts = {}): Btn {
  const c = scene.add.container(x, y) as Btn;
  const bg = nine(scene, 0, 0, 'btn_' + color, w, h, Math.min(26, h / 2 - 2), Math.min(24, h / 2 - 4), Math.min(30, h / 2));
  c.add(bg);
  const size = o.size ?? Math.round(h * 0.44);
  const price0: PriceItem[] | null = o.price ?? (o.sub ? [{ icon: o.subIcon, text: o.sub }] : null);
  const hasSub = !!price0;
  const label_ = txt(scene, 0, hasSub ? -h * 0.2 : -h * 0.07, label, size, C.cream, { weight: '900', sw: Math.max(4, size * 0.22), shadow: true });
  c.add(label_);
  c.label = label_;
  if (o.icon) {
    const ic = img(scene, w / 2 - h * 0.5, -h * 0.06, o.icon, (h * 0.55) / 48);
    c.add(ic);
    label_.x = -h * 0.2;
  }
  let row: PriceRow | null = null;
  if (price0) {
    row = priceRow(scene, 0, h * 0.16, o.subSize ?? Math.round(h * 0.26), w - 18, price0);
    c.add(row);
  }
  c.setPrice = (items: PriceItem[] | string) => row?.set(typeof items === 'string' ? [{ text: items }] : items);
  c.enabled = true;
  c.setLabel = (s: string) => setT(label_, s);
  c.setEnabled = (on: boolean) => {
    c.enabled = on;
    const f = FRAMES[on ? 'btn_' + color : 'btn_grey'];
    bg.setTexture(f.tex, on ? 'btn_' + color : 'btn_grey');
  };
  pressable(scene, c, w, h, cb, () => c.enabled, o.onDisabled, o.silent);
  if (o.glow) {
    const gl = img(scene, 0, 0, 'glow', 1).setTint(0x8fe0ff).setAlpha(0.5);
    gl.setScale((w * 1.5) / 64 / 2, (h * 2.2) / 64 / 2);
    c.addAt(gl, 0);
    scene.tweens.add({ targets: gl, alpha: 0.15, duration: 700, yoyo: true, repeat: -1 });
  }
  return c;
}

export function roundBtn(scene: Phaser.Scene, x: number, y: number, key: string, icon: string, size: number, cb: () => void): Phaser.GameObjects.Container {
  const c = scene.add.container(x, y);
  c.add(img(scene, 0, 0, key, size / 100));
  c.add(img(scene, 0, 0, icon, (size * 0.5) / 48));
  pressable(scene, c, size, size, cb);
  return c;
}

export interface Bar {
  set(pct: number, label?: string): void;
  g: Phaser.GameObjects.Graphics;
  t?: Phaser.GameObjects.Text;
}

export function bar(scene: Phaser.Scene, x: number, y: number, w: number, h: number, color: number, label?: string, fontSize?: number): Bar {
  const g = scene.add.graphics();
  const t = label !== undefined ? txt(scene, x + w / 2, y + h / 2 - 1, label, fontSize ?? Math.round(h * 0.7), C.cream, { weight: '900' }) : undefined;
  const r = h / 2;
  let lastPct = -1;
  let lastLab: string | undefined;
  const b: Bar = {
    g,
    t,
    set(pct: number, lab?: string) {
      pct = Phaser.Math.Clamp(pct, 0, 1);
      // מציירים מחדש רק כשמשהו השתנה (הפס מתעדכן בכל פריים בקרב)
      if (Math.abs(pct - lastPct) < 0.002 && lab === lastLab) return;
      lastPct = pct;
      lastLab = lab;
      g.clear();
      // מסגרת כהה עם שפת זהב, מסילה שקועה, ומילוי מבריק
      g.fillStyle(0x2b1a10, 1).fillRoundedRect(x - 4, y - 4, w + 8, h + 8, r + 4);
      g.lineStyle(1.5, 0xd8a845, 0.8).strokeRoundedRect(x - 2.5, y - 2.5, w + 5, h + 5, r + 2.5);
      g.fillStyle(0x4a2c14, 1).fillRoundedRect(x, y, w, h, r);
      g.fillStyle(0x000000, 0.25).fillRoundedRect(x, y, w, h * 0.4, { tl: r, tr: r, bl: 0, br: 0 });
      const fw = Math.max(pct > 0 ? h : 0, w * pct);
      if (fw > 0) {
        const c = Phaser.Display.Color.IntegerToColor(color);
        const darker = Phaser.Display.Color.GetColor(c.red * 0.72, c.green * 0.72, c.blue * 0.72);
        g.fillStyle(darker, 1).fillRoundedRect(x, y, fw, h, r);
        g.fillStyle(color, 1).fillRoundedRect(x, y, fw, h * 0.78, r);
        g.fillStyle(0xffffff, 0.34).fillRoundedRect(x + 4, y + 2, Math.max(2, fw - 8), h * 0.32, h * 0.16);
      }
      if (t && lab !== undefined) setT(t, lab);
    },
  };
  b.set(0);
  return b;
}

export interface TopBar {
  refresh(): void;
}

export function versionLabel(scene: Phaser.Scene) {
  txt(scene, W / 2, H - 11, `גרסה ${VERSION}`, 14, C.cream, { sw: 3 }).setAlpha(0.85).setDepth(900);
}

export function banner(scene: Phaser.Scene, title: string, y = 52, w = 400): Phaser.GameObjects.Container {
  const c = scene.add.container(W / 2, y);
  c.add(nine(scene, 0, 4, 'banner', w, 96, 90, 0, 0));
  c.add(txt(scene, 0, -8, title, 46, C.ink, { weight: '900', stroke: '#fff3cf', sw: 4 }));
  return c;
}

export function topBar(scene: Phaser.Scene, title?: string): TopBar {
  const s = G.save;
  // זהב ויהלומים - מעוגן לפינה השמאלית
  const lx = L(0);
  nine(scene, lx + 150, 68, 'panel_wood', 252, 112, 24);
  img(scene, lx + 62, 46, 'coin', 0.78);
  img(scene, lx + 62, 90, 'gem', 0.74);
  const gold = txt(scene, lx + 252, 46, '', 25, C.gold, { ox: 1, weight: '900' });
  const gems = txt(scene, lx + 252, 90, '', 25, C.blue, { ox: 1, weight: '900' });
  // גיבור - מעוגן לפינה הימנית
  const rx = R(0);
  nine(scene, rx + 1124, 62, 'panel_wood', 268, 96, 24);
  const px = rx + 1010;
  const py = 62;
  const ring = scene.add.graphics();
  img(scene, px, py, 'portrait_ring', 1.02);
  img(scene, px, py, 'por_hero', 1.1);
  const lvl = txt(scene, rx + 1238, 42, '', 24, C.gold, { ox: 1, weight: '900' });
  txt(scene, rx + 1238, 82, HERO_NAME, 22, C.cream, { ox: 1 });
  if (title) banner(scene, title);
  versionLabel(scene);
  const tb: TopBar = {
    refresh() {
      setT(gold, `${fmt(s.gold)} זהב`);
      setT(gems, `${fmt(s.gems)} יהלומים`);
      setT(lvl, `רמה ${s.heroLvl}`);
      const pct = s.heroLvl >= MAX_HERO_LEVEL ? 1 : s.heroXp / xpToNext(s.heroLvl);
      // טבעת ניסיון: מסילה כהה, קשת זהב מבריקה ונקודת זוהר בקצה
      ring.clear();
      const a1 = -Math.PI / 2 + Math.PI * 2 * Math.max(0.02, pct);
      ring.lineStyle(11, 0x2b1a10, 1).strokeCircle(px, py, 50);
      ring.lineStyle(7, 0x2c4466, 1).strokeCircle(px, py, 50);
      ring.lineStyle(7, 0xe0a020, 1);
      ring.beginPath();
      ring.arc(px, py, 50, -Math.PI / 2, a1, false);
      ring.strokePath();
      ring.lineStyle(3, 0xfff0a0, 0.9);
      ring.beginPath();
      ring.arc(px, py, 51.5, -Math.PI / 2, a1, false);
      ring.strokePath();
      ring.fillStyle(0xfff6c0, 1).fillCircle(px + Math.cos(a1) * 50, py + Math.sin(a1) * 50, 5);
    },
  };
  tb.refresh();
  return tb;
}

export interface Modal {
  c: Phaser.GameObjects.Container;
  close(): void;
}

export function modal(scene: Phaser.Scene, w: number, h: number, title?: string, onClose?: () => void, closable = true): Modal {
  const c = scene.add.container(0, 0).setDepth(1000);
  const dim = scene.add.rectangle(W / 2, H / 2, W * 3, H * 2, 0x120a05, 0.66).setInteractive();
  c.add(dim);
  const box = scene.add.container(W / 2, H / 2);
  c.add(box);
  // זוהר חם רך מאחורי החלון
  const gl = img(scene, 0, 0, 'glow', 1).setTint(0xffd27a).setAlpha(0.32);
  gl.setScale(gl.scaleX * ((w * 1.9) / 64), gl.scaleY * ((h * 1.9) / 64));
  box.add(gl);
  box.add(nine(scene, 0, 0, 'panel_wood', w, h, 24));
  box.add(nine(scene, 0, 0, 'panel_parch', w - 30, h - 30, 22));
  if (title) box.add(txt(scene, 0, -h / 2 + 52, title, 38, C.ink, { weight: '900', stroke: '#fff3cf', sw: 4 }));
  const m: Modal = {
    c: box,
    close() {
      c.destroy();
      onClose?.();
    },
  };
  if (closable) {
    const x = roundBtn(scene, w / 2 - 14, -h / 2 + 14, 'round_red', 'ic_close', 56, () => m.close());
    box.add(x);
  }
  box.setScale(0.85);
  box.setAlpha(0);
  scene.tweens.add({ targets: box, scale: 1, alpha: 1, duration: 170, ease: 'Back.Out' });
  return m;
}

export function toast(scene: Phaser.Scene, s: string, color: string = C.cream) {
  const c = scene.add.container(W / 2, H - 150).setDepth(2000);
  const t = txt(scene, 0, 0, s, 24, color, { weight: '900' });
  c.add(nine(scene, 0, 0, 'pill', t.width + 40, 50, 20));
  c.add(t);
  c.setAlpha(0);
  scene.tweens.add({ targets: c, alpha: 1, y: H - 170, duration: 160 });
  scene.tweens.add({ targets: c, alpha: 0, delay: 1500, duration: 350, onComplete: () => c.destroy() });
}

/** מספר מרחף (זהב שהתקבל וכו') */
export function floatText(scene: Phaser.Scene, x: number, y: number, s: string, color: string) {
  const t = txt(scene, x, y, s, 26, color, { weight: '900' }).setDepth(2000);
  scene.tweens.add({ targets: t, y: y - 50, alpha: 0, duration: 800, ease: 'Cubic.Out', onComplete: () => t.destroy() });
}

export function rewardChip(scene: Phaser.Scene, x: number, y: number, icon: string, value: string, color: string = C.cream): Phaser.GameObjects.Container {
  const c = scene.add.container(x, y);
  c.add(img(scene, 0, 0, icon, 0.6));
  c.add(txt(scene, 0, 24, value, 17, color, { weight: '900' }));
  return c;
}

export interface Slider extends Phaser.GameObjects.Container {
  setValue(v: number): void;
}

/**
 * מחוון (0..1). בממשק מימין לשמאל הערך גדל לכיוון שמאל, כמו מחוונים באנדרואיד בעברית.
 * גרירה של הידית או לחיצה על המסילה.
 */
export function slider(scene: Phaser.Scene, x: number, y: number, w: number, value: number, onChange: (v: number) => void, onEnd?: () => void): Slider {
  const c = scene.add.container(x, y) as Slider;
  const g = scene.add.graphics();
  const knob = img(scene, 0, 0, 'slider_knob', 0.95);
  c.add([g, knob]);
  let v = Phaser.Math.Clamp(value, 0, 1);
  const draw = () => {
    g.clear();
    g.fillStyle(0x2b1a10, 1).fillRoundedRect(-w / 2 - 3, -9, w + 6, 18, 9);
    g.fillStyle(0x8a6a3a, 1).fillRoundedRect(-w / 2, -6, w, 12, 6);
    const fw = w * v;
    if (fw > 1) g.fillStyle(0x6fd04a, 1).fillRoundedRect(w / 2 - fw, -6, fw, 12, 6);
    knob.x = w / 2 - fw;
  };
  const setFromPointer = (p: Phaser.Input.Pointer) => {
    const local = p.worldX - (c.parentContainer ? c.parentContainer.x : 0) - c.x;
    v = Phaser.Math.Clamp((w / 2 - local) / w, 0, 1);
    draw();
    onChange(v);
  };
  c.setSize(w + 40, 48);
  c.setInteractive({ useHandCursor: true, draggable: true });
  c.on('pointerdown', setFromPointer);
  c.on('drag', (p: Phaser.Input.Pointer) => setFromPointer(p));
  c.on('dragend', () => onEnd?.());
  c.on('pointerup', () => onEnd?.());
  c.setValue = (nv: number) => {
    v = Phaser.Math.Clamp(nv, 0, 1);
    draw();
  };
  draw();
  return c;
}
