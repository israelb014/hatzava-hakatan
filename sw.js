/* הצבא הקטן - service worker (נוצר אוטומטית בזמן הבנייה) */
const VERSION = '1.2.0';
const CACHE = 'hk-' + VERSION;
const ASSETS = ["./","./assets/art/backgrounds/bg_demon.jpg","./assets/art/backgrounds/bg_desert.jpg","./assets/art/backgrounds/bg_forest.jpg","./assets/art/backgrounds/bg_ice.jpg","./assets/art/backgrounds/bg_meadow.jpg","./assets/art/manifest.json","./assets/art/sprites/boss_icegiant.png","./assets/art/sprites/boss_impking.png","./assets/art/sprites/boss_lord.png","./assets/art/sprites/boss_spirit.png","./assets/art/sprites/boss_sultan.png","./assets/art/sprites/enemy_brute.png","./assets/art/sprites/enemy_darcher.png","./assets/art/sprites/enemy_golem.png","./assets/art/sprites/enemy_imp.png","./assets/art/sprites/enemy_scorp.png","./assets/art/sprites/enemy_shaman.png","./assets/art/sprites/enemy_skel.png","./assets/art/sprites/fx_arrow.png","./assets/art/sprites/fx_bolt.png","./assets/art/sprites/fx_demon_arrow.png","./assets/art/sprites/fx_dust.png","./assets/art/sprites/fx_fireball.png","./assets/art/sprites/fx_heal.png","./assets/art/sprites/fx_magic_orb.png","./assets/art/sprites/icon_chest_closed.png","./assets/art/sprites/icon_chest_open.png","./assets/art/sprites/icon_coin.png","./assets/art/sprites/icon_gem.png","./assets/art/sprites/icon_potion.png","./assets/art/sprites/item_armor.png","./assets/art/sprites/item_gloves.png","./assets/art/sprites/item_helmet.png","./assets/art/sprites/item_ring.png","./assets/art/sprites/item_shield.png","./assets/art/sprites/item_weapon.png","./assets/art/sprites/unit_archer.png","./assets/art/sprites/unit_drummer.png","./assets/art/sprites/unit_giant.png","./assets/art/sprites/unit_guardian.png","./assets/art/sprites/unit_healer.png","./assets/art/sprites/unit_hero.png","./assets/art/sprites/unit_mage.png","./assets/art/sprites/unit_samurai.png","./assets/art/sprites/unit_sniper.png","./assets/art/sprites/unit_spear.png","./assets/art/sprites/unit_sword.png","./assets/index-C1IHu0kI.js","./assets/index-CKtauwb9.css","./download.html","./fonts/rubik-hebrew-500-normal.woff2","./fonts/rubik-hebrew-700-normal.woff2","./fonts/rubik-hebrew-900-normal.woff2","./fonts/rubik-latin-500-normal.woff2","./fonts/rubik-latin-700-normal.woff2","./fonts/rubik-latin-900-normal.woff2","./icons/icon-192.png","./icons/icon-512.png","./icons/icon-maskable-512.png","./index.html","./manifest.webmanifest"];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('hk-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (e) => {
  if (e.data === 'skip-waiting') self.skipWaiting();
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  e.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const hit = await cache.match(req, { ignoreSearch: req.mode === 'navigate' });
      if (hit) return hit;
      try {
        const res = await fetch(req);
        if (res.ok) cache.put(req, res.clone());
        return res;
      } catch (err) {
        if (req.mode === 'navigate') {
          const index = await cache.match('./index.html');
          if (index) return index;
        }
        throw err;
      }
    }),
  );
});
