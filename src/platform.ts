// התאמות פלטפורמה: PWA, אנדרואיד (Capacitor), חלונות HTML לגיבוי ולעדכונים
import { registerPlugin } from '@capacitor/core';
import { G, VERSION, persist } from './core';
import { exportCode, importCode, SAVE_KEY } from './game/save';
import { audio } from './audio';
import { pickApkUpdate, newer, type ReleaseInfo } from './game/version';

const REPO = 'israelb014/hatzava-hakatan';

interface CapWindow {
  Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string };
}
export const isNative = () => !!(window as unknown as CapWindow).Capacitor?.isNativePlatform?.();
export const isElectron = () => /electron/i.test(navigator.userAgent);

const ICON = {
  copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="11" height="11" rx="2.5"/><path d="M5 15V6.5A2.5 2.5 0 0 1 7.5 4H15"/></svg>',
  down: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11M7 11l5 5 5-5M5 20h14"/></svg>',
  up: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 16V5M7 9l5-5 5 5M5 20h14"/></svg>',
  restore: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12a8 8 0 1 0 3-6.2M4 4v5h5"/></svg>',
};

function openOverlay(html: string): HTMLElement {
  const ov = document.getElementById('overlay')!;
  ov.innerHTML = `<div class="dlg">${html}</div>`;
  ov.classList.add('open');
  ov.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => audio.play('click')));
  return ov;
}
function closeOverlay() {
  const ov = document.getElementById('overlay')!;
  ov.classList.remove('open');
  ov.innerHTML = '';
}

export function confirmDialog(title: string, text: string, ok: string, cb: () => void) {
  const ov = openOverlay(`<h2>${title}</h2><p>${text}</p><div class="row"><button id="d-ok">${ok}</button><button id="d-no" class="grey">ביטול</button></div>`);
  ov.querySelector('#d-ok')!.addEventListener('click', () => {
    closeOverlay();
    cb();
  });
  ov.querySelector('#d-no')!.addEventListener('click', closeOverlay);
}

interface ShareFilePlugin {
  share(o: { name: string; text: string }): Promise<void>;
}

/** שם קובץ הגיבוי, כולל התאריך */
function backupFileName(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `hatzava-hakatan-backup-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}.txt`;
}

/** שומר את קוד הגיבוי כקובץ: באנדרואיד דרך חלון השיתוף, בשאר הפלטפורמות כהורדה */
async function saveBackupFile(code: string): Promise<boolean> {
  const name = backupFileName();
  if (isNative()) {
    await registerPlugin<ShareFilePlugin>('ShareFile').share({ name, text: code });
    return true;
  }
  const blob = new Blob([code + '\n'], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return true;
}

/** פותח בחירת קובץ ומחזיר את התוכן שלו */
function pickTextFile(): Promise<string | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.txt,text/plain';
    input.style.display = 'none';
    document.body.appendChild(input);
    let done = false;
    const finish = (v: string | null) => {
      if (done) return;
      done = true;
      input.remove();
      resolve(v);
    };
    input.addEventListener('change', () => {
      const f = input.files?.[0];
      if (!f || f.size > 2_000_000) return finish(null);
      f.text().then(finish, () => finish(null));
    });
    // ביטול בחירת הקובץ
    input.addEventListener('cancel', () => finish(null));
    window.addEventListener('focus', () => setTimeout(() => !input.files?.length && finish(null), 1500), { once: true });
    input.click();
  });
}

/** עותק של השמירה לפני איפוס, ליתר ביטחון (נדרס רק באיפוס הבא) */
export function backupBeforeReset() {
  try {
    localStorage.setItem(SAVE_KEY + '_before_reset', JSON.stringify(G.save));
  } catch {
    /* אין מקום */
  }
}

/** ייצוא וייבוא התקדמות: העתקת קוד, שמירה לקובץ, ושחזור מקוד או מקובץ */
export function openBackupDialog(onImport: () => void) {
  const code = exportCode(G.save);
  const ov = openOverlay(
    `<h2>ייצוא וייבוא התקדמות</h2><p>שמרו את ההתקדמות כקוד או כקובץ. במכשיר אחר (או אחרי התקנה מחדש) משחזרים מהקוד או מהקובץ.</p>` +
      `<textarea id="d-code" spellcheck="false" autocomplete="off" autocapitalize="off"></textarea><div class="msg" id="d-msg"></div>` +
      `<div class="row"><button id="d-copy" class="blue">${ICON.copy}העתק קוד</button><button id="d-file" class="blue">${ICON.down}שמור לקובץ</button></div>` +
      `<div class="row"><button id="d-imp">${ICON.restore}שחזר מקוד</button><button id="d-load">${ICON.up}שחזר מקובץ</button><button id="d-close" class="grey">סגור</button></div>`,
  );
  const ta = ov.querySelector('#d-code') as HTMLTextAreaElement;
  const msg = ov.querySelector('#d-msg') as HTMLElement;
  ta.value = code;
  const say = (t: string, ok: boolean) => {
    msg.textContent = t;
    msg.className = 'msg ' + (ok ? 'ok' : 'err');
  };
  const restore = (text: string) => {
    const v = text.trim();
    if (!v || v === code) return say('הדביקו כאן קוד גיבוי, או בחרו קובץ גיבוי', false);
    const s = importCode(v);
    if (!s) return say('הקוד או הקובץ אינם תקינים', false);
    const stars = s.stars.filter((x) => x > 0).length;
    confirmDialog('שחזור התקדמות', `בגיבוי: גיבור ברמה ${s.heroLvl}, ${stars} שלבים. ההתקדמות במכשיר הזה תוחלף. להמשיך?`, 'שחזר', () => {
      backupBeforeReset();
      G.save = s;
      audio.sfxOn = s.settings.sfx;
      audio.setMusic(s.settings.music);
      audio.setVolumes(s.settings.musicVol, s.settings.sfxVol);
      persist();
      onImport();
    });
  };
  ov.querySelector('#d-copy')!.addEventListener('click', async () => {
    ta.value = code;
    ta.select();
    try {
      await navigator.clipboard.writeText(code);
      say('הקוד הועתק', true);
    } catch {
      const ok = document.execCommand('copy');
      say(ok ? 'הקוד הועתק' : 'סמנו את הקוד והעתיקו אותו ידנית', ok);
    }
  });
  ov.querySelector('#d-file')!.addEventListener('click', async () => {
    try {
      await saveBackupFile(code);
      say(isNative() ? 'בחרו היכן לשמור את הקובץ' : 'קובץ הגיבוי נשמר', true);
    } catch {
      say('השמירה לקובץ נכשלה - העתיקו את הקוד במקום', false);
    }
  });
  ov.querySelector('#d-imp')!.addEventListener('click', () => restore(ta.value));
  ov.querySelector('#d-load')!.addEventListener('click', async () => {
    const text = await pickTextFile();
    if (text === null) return say('לא נבחר קובץ', false);
    restore(text);
  });
  ov.querySelector('#d-close')!.addEventListener('click', closeOverlay);
}

/** מחכה עד שאין חלון פתוח ואין קרב, כדי שהודעת עדכון לא תקטע את השחקן */
async function waitForIdle() {
  for (let i = 0; i < 600; i++) {
    const ov = document.getElementById('overlay');
    const g = (window as unknown as { __game?: { scene: { isActive(k: string): boolean } } }).__game;
    if (!ov?.classList.contains('open') && g && !g.scene.isActive('Battle') && !g.scene.isActive('Boot')) return;
    await new Promise((r) => setTimeout(r, 2000));
  }
}

/** כפתור החזרה של אנדרואיד: מחזיר true אם המשחק טיפל בו */
function handleBack(): boolean {
  const ov = document.getElementById('overlay')!;
  if (ov.classList.contains('open')) {
    closeOverlay();
    return true;
  }
  return G.onBack ? G.onBack() : false;
}

// ---------- אנדרואיד ----------
interface UpdaterPlugin {
  downloadAndInstall(o: { url: string }): Promise<void>;
  addListener(ev: 'progress', cb: (d: { percent: number }) => void): Promise<{ remove: () => void }>;
}

async function checkAndroidUpdate() {
  try {
    const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' } });
    if (!r.ok) return;
    const up0 = pickApkUpdate((await r.json()) as ReleaseInfo, VERSION);
    if (!up0) return;
    // לא קוטעים חלון פתוח או קרב: מחכים לרגע פנוי
    await waitForIdle();
    const ver = up0.version;
    const apk = { browser_download_url: up0.url };
    const ov = openOverlay(
      `<h2>יש גרסה חדשה</h2><p>גרסה ${ver} מוכנה להתקנה. ההתקדמות שלך נשמרת.</p>` +
        `<svg class="ring" id="d-ring" viewBox="0 0 120 120" style="display:none"><circle cx="60" cy="60" r="50" fill="none" stroke="#c9a05a" stroke-width="12"/><circle id="d-arc" cx="60" cy="60" r="50" fill="none" stroke="#e8641e" stroke-width="12" stroke-linecap="round" stroke-dasharray="314" stroke-dashoffset="314" transform="rotate(-90 60 60)"/></svg>` +
        `<div class="msg" id="d-msg"></div><div class="row" id="d-row"><button id="d-ok">${ICON.down}עדכן</button><button id="d-no" class="grey">אחר כך</button></div>`,
    );
    ov.querySelector('#d-no')!.addEventListener('click', closeOverlay);
    ov.querySelector('#d-ok')!.addEventListener('click', async () => {
      const msg = ov.querySelector('#d-msg') as HTMLElement;
      const ring = ov.querySelector('#d-ring') as HTMLElement;
      const arc = ov.querySelector('#d-arc') as SVGCircleElement;
      (ov.querySelector('#d-row') as HTMLElement).style.display = 'none';
      ring.style.display = 'block';
      msg.textContent = 'מוריד את העדכון...';
      msg.className = 'msg';
      try {
        const up = registerPlugin<UpdaterPlugin>('Updater');
        const sub = await up.addListener('progress', (d) => {
          arc.setAttribute('stroke-dashoffset', String(314 * (1 - d.percent / 100)));
          msg.textContent = `מוריד את העדכון... ${Math.round(d.percent)}%`;
        });
        await up.downloadAndInstall({ url: apk.browser_download_url });
        sub.remove();
        msg.textContent = 'אשר את ההתקנה בחלון שנפתח';
        msg.className = 'msg ok';
        (ov.querySelector('#d-row') as HTMLElement).style.display = 'flex';
      } catch {
        // גיבוי: פתיחת קובץ ה-APK בדפדפן
        msg.textContent = 'ההורדה נכשלה - פותח בדפדפן';
        msg.className = 'msg err';
        (ov.querySelector('#d-row') as HTMLElement).style.display = 'flex';
        window.open(apk.browser_download_url, '_system');
      }
    });
  } catch {
    /* אין אינטרנט - המשחק עובד גם בלי */
  }
}

// ---------- PWA ----------
/**
 * גרסה חדשה של אתר הדפדפן נכנסת לתוקף בהפעלה הבאה: אם בהפעלה יש גרסה שמחכה,
 * מפעילים אותה וטוענים מחדש לפני שהמשחק מתחיל (ההתקדמות שמורה ב-localStorage ולא נפגעת).
 * מחזיר true אם הדף עומד להיטען מחדש.
 */
export async function applyWaitingUpdate(): Promise<boolean> {
  if (!('serviceWorker' in navigator) || !import.meta.env.PROD || !location.protocol.startsWith('http') || isNative() || isElectron()) return false;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg?.waiting || !navigator.serviceWorker.controller) return false;
    const w = reg.waiting;
    await new Promise<void>((resolve) => {
      navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), { once: true });
      w.postMessage('skip-waiting');
      setTimeout(resolve, 3000);
    });
    location.reload();
    return true;
  } catch {
    return false;
  }
}

async function initServiceWorker() {
  if (!('serviceWorker' in navigator) || !import.meta.env.PROD || !location.protocol.startsWith('http')) return;
  try {
    const reg = await navigator.serviceWorker.register('./sw.js');
    // בודקים מדי פעם אם יש גרסה חדשה; היא תורד ברקע ותיכנס לתוקף בהפעלה הבאה
    const check = () => void reg.update().catch(() => {});
    setInterval(check, 30 * 60 * 1000);
    document.addEventListener('visibilitychange', () => !document.hidden && check());
  } catch {
    /* ללא service worker */
  }
}

// ---------- חלונות ולינוקס ----------
async function checkDesktopUpdate() {
  try {
    const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' } });
    if (!r.ok) return;
    const rel = (await r.json()) as ReleaseInfo;
    if (!rel.tag_name || !newer(rel.tag_name, VERSION)) return;
    await waitForIdle();
    const win = /windows/i.test(navigator.userAgent);
    const asset = rel.assets?.find((a) => (win ? a.name.endsWith('.exe') : a.name.endsWith('.AppImage')));
    const url = asset?.browser_download_url ?? `https://github.com/${REPO}/releases/latest`;
    const ver = rel.tag_name.replace(/^v/, '');
    const ov = openOverlay(
      `<h2>יש גרסה חדשה</h2><p>גרסה ${ver} זמינה. העדכון יורד ברקע ויותקן אוטומטית בהפעלה הבאה. אפשר גם להוריד אותו עכשיו. ההתקדמות שלך נשמרת.</p>` +
        `<div class="row"><button id="d-ok">${ICON.down}הורד עדכון</button><button id="d-no" class="grey">אחר כך</button></div>`,
    );
    ov.querySelector('#d-no')!.addEventListener('click', closeOverlay);
    ov.querySelector('#d-ok')!.addEventListener('click', () => {
      window.open(url, '_blank');
      closeOverlay();
    });
  } catch {
    /* אין אינטרנט */
  }
}

export function initPlatform() {
  if (isNative()) void checkAndroidUpdate();
  else if (isElectron()) void checkDesktopUpdate();
  else void initServiceWorker();
  if (isElectron()) document.title = 'הצבא הקטן';
  (window as unknown as { __hkBack: () => boolean }).__hkBack = handleBack;
}
