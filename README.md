# FLUX ZERO

Mobil, webbaserad anti-gravitationsracer i mörk neon sci-fi. Vite + Three.js (TypeScript). Allt – bana, skepp, ljud, grafik – är egenritat/genererat; inget kommer från andra spel.

## Köra lokalt

```bash
npm install
npm run dev          # http://localhost:5173  (tangentbord: ← → / A D, mellanslag = boost, Esc = paus)
npm run build        # typkontroll + produktionsbygge i dist/
npm run preview      # servera dist/ lokalt
```

## Testa på din telefon

Lutningssensorn (DeviceOrientation) kräver **HTTPS** på både iPhone och Android – vanlig `http://192.168…` räcker inte.

**Alternativ A – lokalt med HTTPS (samma Wi‑Fi som datorn)**
1. `npm run dev:https`
2. Öppna `https://<datorns-IP>:5173` som Vite skriver ut under *Network*.
3. Webbläsaren varnar för självsignerat certifikat → *Avancerat → Fortsätt*.

**Alternativ B – publicera och öppna länken** (se nedan). Enklast och närmast verkligheten.

**Alternativ C – tunnel** t.ex. `npx cloudflared tunnel --url http://localhost:5173` ger en https-länk.

Tips: lägg till på hemskärmen (iPhone: Dela → Lägg till på hemskärmen · Android: ⋮ → Installera app) för helskärm. Håll telefonen liggande, lås rotationen, tryck **Starta** → tillåt rörelsesensorer → **kalibrera** → kör.

## Publicera

**GitHub Pages** (förberett i `.github/workflows/deploy.yml`):
1. Repo → *Settings → Pages → Source: GitHub Actions*.
2. Slå ihop `prototype` till `main` (eller kör workflowet manuellt under *Actions*). Sidan hamnar på `https://<användare>.github.io/<repo>/`.

**Netlify/Vercel**: peka på repot, build `npm run build`, output `dist`. Sätt miljövariabeln `VITE_SITE_URL` till den publika adressen (används i Open Graph-taggar och delningslänk). Om sidan ligger under en underkatalog, sätt även `VITE_BASE` (t.ex. `/flux-zero/`).

## Struktur

```
src/strings.ts        All UI-text (engelska + svenska, auto efter telefonens språk). Lägg till språk här.
src/main.ts           Flöde: meny → kalibrering → nedräkning → race → resultat
src/game/track.ts     Bana (spline + ramar + bankning)      world.ts  väg, väggar, stad, bågar, plattor
src/game/ship.ts      Skeppsfysik + modell                  camera.ts följ-kamera, FOV, skak     fx.ts ljusstreck   post.ts bloom + aberration + vinjett (av på Grafik: Låg, stängs av automatiskt om bildrutorna blir långsamma)
src/input.ts          Lutning (iOS-tillstånd, kalibrering), knappar, tangentbord
src/audio/audio.ts    Motorljud + effekter (Web Audio)      music.ts  mp3 med crossfade
src/data/leaderboard.ts  Topplista: LocalStore (nu) / SupabaseStore (förberedd)
src/ui/ui.ts, style.css  Alla skärmar och HUD
public/audio/         Lägg musik här (se README där)
scripts/make-assets.mjs  Genererar platshållarikoner + og-bild
```

## Musik

Lägg `menu.mp3`, `race.mp3`, `lastlap.mp3`, `record.mp3` i `public/audio/`. Saknas filer är det tyst för just den låten. Detaljer i `public/audio/README.md`.

## Topplista online (Supabase, ej aktiverad)

Koden använder gränssnittet `LeaderboardStore`. Sätt `VITE_SUPABASE_URL` och `VITE_SUPABASE_ANON_KEY` så används `SupabaseStore` (med lokal reserv). Tabell:

```sql
create table scores (id bigint generated always as identity primary key, name text not null check (char_length(name) = 3), ms int not null check (ms > 10000), ts bigint not null);
alter table scores enable row level security;
create policy "läs" on scores for select using (true);
create policy "skriv" on scores for insert with check (true);
```
Obs: öppen insättning går att fuska med – lägg valideringen i en Edge Function innan ni går live.

## Platshållare att byta

`public/icons/icon-512.png` (512×512, ogenomskinlig), `icon-192.png`, `apple-touch-icon.png`, `public/og-image.png` (1200×630). Skapade av `npm run assets`.
