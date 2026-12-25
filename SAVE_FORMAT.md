# Save format — הצבא הקטן

This file documents how the game stores player progress. Rule for every future change: **never rename, delete or change the shape of an existing key or field**. Only add new fields, give them defaults in `sanitize()` (`src/game/save.ts`), bump `SAVE_VERSION`, and add a step to `migrate()`.

## Where progress lives

All progress is in **one `localStorage` entry**. No other storage (cookies, IndexedDB, sessionStorage, files) holds progress.

| Key | Written by | Contents |
| --- | --- | --- |
| `hatzava-hakatan-save-v1` | every version since 1.0.0 | The save, as JSON (below). The `-v1` in the name is historical and never changes. |
| `hatzava-hakatan-save-v1-backup-1` | 1.0.4 – 1.0.5 | Raw copy of a schema-1 save, taken before the schema 1 → 2 migration. Never overwritten. |
| `hatzava-hakatan-save-v1_backup_v<N>` | 1.1.0 and later | Raw copy of a schema-N save, taken before migrating it to the current schema. Written only if the key does not exist yet, so the first backup is never overwritten. |

`localStorage` is per origin, so the app identity must stay the same on every platform for progress to carry over:

| Platform | Origin / identity (do not change) |
| --- | --- |
| Web / PWA | `https://israelb014.github.io` (game at `/hatzava-hakatan/`) |
| Android | package `io.github.israelb014.hatzavahakatan`, WebView origin `https://localhost` (`androidScheme: https`), signed in CI by `scripts/sign-apk.sh` (original key for v1/v2, rotated key for v3 with a lineage from the original key; keys only in GitHub Secrets) |
| Windows / Linux | Electron `appId` `io.github.israelb014.hatzavahakatan`, `productName` `HatzavaHakatan` (the user-data folder is named after it), page loaded from `dist/index.html` |

## The save object

`v` is the schema version (`SAVE_VERSION`). Current: **3**.

| Field | Type | Since | Meaning |
| --- | --- | --- | --- |
| `v` | number | 1 | Schema version. |
| `gold`, `gems` | number | 1 | Currencies. |
| `heroLvl`, `heroXp` | number | 1 | Hero level (1–50) and XP toward the next level. |
| `units` | `{ [unitId]: { lvl, count } }` | 1 | Unit levels (1–30) and how many are in the army. New unit ids (`sniper`, `guardian`, `drummer`, schema 3) default to `{ lvl: 1, count: 0 }`. |
| `reserve` | `{ [unitId]: number }` | 2 | Soldiers in the reserve (not sent to battle). |
| `stars` | number[] | 1 | Normal-mode stars per level, index = level − 1. Was 48 long; from schema 3 it is 63 long (levels 49–63 are world 5). Old entries are kept as they are. |
| `equip` | `{ helmet, armor, weapon, shield, gloves, ring: Item \| null }` | 1 | Equipped hero items. |
| `inv` | Item[] | 1 | Inventory (max 200). Item = `{ id, slot, rarity 0–4, lvl, atk, def, hp, spd }`. |
| `skills` | number[3] | 1 | Levels of the three hero skills. |
| `nextItemId` | number | 1 | Next item id. |
| `daily` | `{ day, quests: [{ id, claimed }], counters }` | 1 | Daily quests (reset at local midnight). |
| `ach` | `{ [achId]: tierClaimed }` | 1 | Achievement tiers already claimed. |
| `stats` | `{ [stat]: number }` | 1 | Lifetime counters (kills, wins, recruits, …). |
| `settings` | `{ music, sfx, musicVol, sfxVol }` | 1 / 3 | `music`, `sfx` (schema 1) are "not muted" flags. `musicVol`, `sfxVol` (schema 3) are volumes 0–1, default 0.8 / 0.9. |
| `tutorialDone` | boolean | 1 | First-launch tutorial seen. |
| `hard` | `{ stars: number[63] }` | 3 | **Hard mode** stars, separate from `stars`. Hard mode never writes to `stars`. |
| `challenge` | object | 3 | **Daily challenge**: `lastDone`, `streak`, `bestStreak`, `total`, `day`, `dayStars`, `dayTime`, `rewarded`, `bestStars`, `bestTime`. |

## Migrations (`migrate()` + `sanitize()` in `src/game/save.ts`)

Loading always goes: read raw string → if its `v` is older than `SAVE_VERSION`, copy the raw string to `…_backup_v<old>` (only if that key is empty) → `migrate()` → `sanitize()` fills every missing field with its default and clamps bad values → save.

- **1 → 2**: adds `reserve`. Giants now take 3 army slots and samurai 2; soldiers over capacity move to the reserve (`fitArmy`). Nothing is deleted.
- **2 → 3**: adds `hard`, `challenge`, `settings.musicVol`, `settings.sfxVol`, the three new unit ids, and extends `stars` with 15 zeros for world 5. No existing field changes.

Content that unlocks after the campaign (world 5, hard mode, daily challenge) is derived from `stars[47] > 0`, so a save that has finished the campaign has all of it open as soon as it loads. Nothing new needs to be written for that.

## Backup codes and files

Settings → **קוד גיבוי** exports the save as a text code `HK1.<checksum>.<base64 JSON>`, which can be copied, saved as a `.txt` file, and restored from either. Codes from every schema version (1–3) are accepted and migrated the same way.

## Tests

`tests/save-migration.test.ts` loads `tests/fixtures/save-1.0.5.json` — a save produced by the released 1.0.5 game after finishing all 48 levels — and checks that every level, star, currency, unit, item and setting survives, that the raw backup is written and never overwritten, and that the post-campaign content is unlocked.
