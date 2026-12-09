// מטמון לטקסטורות שנוצרות בעלייה (אטלס הדמויות והרקעים).
// בהפעלה הראשונה של כל גרסה הטקסטורות מצוירות מ-SVG ונשמרות כ-PNG; בהפעלות הבאות הן נטענות ישר,
// וזה מקצר מאוד את זמן העלייה במכשירים חלשים. אם המטמון לא זמין - פשוט מציירים מחדש.
import Phaser from 'phaser';
import { FRAMES, type FrameInfo } from './svg';

// לא מתחיל ב-"hk-" כדי שה-service worker לא ימחק אותו
const CACHE = 'hatzava-textures';

interface Meta {
  version: string;
  textures: { key: string; frames: Record<string, [number, number, number, number]> }[];
  info: Record<string, FrameInfo>;
}

const enabled = () => typeof caches !== 'undefined' && !import.meta.env.DEV && location.protocol !== 'file:';

export async function loadTextureCache(scene: Phaser.Scene, version: string): Promise<boolean> {
  if (!enabled()) return false;
  try {
    const cache = await caches.open(CACHE);
    const metaRes = await cache.match(`./tex/${version}/meta.json`);
    if (!metaRes) return false;
    const meta = (await metaRes.json()) as Meta;
    if (meta.version !== version) return false;
    const loaded = await Promise.all(
      meta.textures.map(async (t) => {
        const r = await cache.match(`./tex/${version}/${t.key}.png`);
        if (!r) throw new Error('missing ' + t.key);
        const bmp = await createImageBitmap(await r.blob());
        const c = document.createElement('canvas');
        c.width = bmp.width;
        c.height = bmp.height;
        c.getContext('2d')!.drawImage(bmp, 0, 0);
        bmp.close();
        return { t, c };
      }),
    );
    for (const { t, c } of loaded) {
      if (scene.textures.exists(t.key)) scene.textures.remove(t.key);
      const tex = scene.textures.addCanvas(t.key, c)!;
      for (const [name, [x, y, w, h]] of Object.entries(t.frames)) tex.add(name, 0, x, y, w, h);
    }
    Object.assign(FRAMES, meta.info);
    return true;
  } catch {
    return false;
  }
}

export async function saveTextureCache(scene: Phaser.Scene, version: string, keys: string[]): Promise<void> {
  if (!enabled()) return;
  try {
    // מוחקים מטמון של גרסאות קודמות
    await caches.delete(CACHE);
    const cache = await caches.open(CACHE);
    const meta: Meta = { version, textures: [], info: { ...FRAMES } };
    for (const key of keys) {
      const tex = scene.textures.get(key);
      const src = tex.getSourceImage() as HTMLCanvasElement;
      // טקסטורה שלא נשמרה - לא כותבים את המטמון בכלל, כדי שהטעינה הבאה לא תחסיר אותה
      if (!(src instanceof HTMLCanvasElement)) return;
      const blob = await new Promise<Blob | null>((res) => src.toBlob(res, 'image/png'));
      if (!blob) return;
      const frames: Meta['textures'][number]['frames'] = {};
      for (const name of tex.getFrameNames()) {
        const f = tex.get(name);
        frames[name] = [f.cutX, f.cutY, f.cutWidth, f.cutHeight];
      }
      await cache.put(`./tex/${version}/${key}.png`, new Response(blob, { headers: { 'Content-Type': 'image/png' } }));
      meta.textures.push({ key, frames });
      // מפנים את הזמן לציור המשחק בין טקסטורה לטקסטורה
      await new Promise((r) => setTimeout(r, 30));
    }
    await cache.put(`./tex/${version}/meta.json`, new Response(JSON.stringify(meta), { headers: { 'Content-Type': 'application/json' } }));
  } catch {
    /* אין מקום או אין תמיכה - ממשיכים בלי מטמון */
  }
}
