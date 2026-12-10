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
src/game/track.ts     Bana (spline + ramar + bankning)      tracks.ts banor som data (Neonstaden, Solkusten, Glödklyftan, Kromspiran)   world.ts  väg, väggar, stad/kust, tunnel, bågar, plattor
src/game/ship.ts      Skeppsfysik + modell                  camera.ts följ-kamera, FOV, skak     fx.ts ljusstreck   post.ts bloom + aberration + vinjett (av på Grafik: Låg, stängs av automatiskt om bildrutorna blir långsamma)
src/input.ts          Lutning (iOS-tillstånd, kalibrering), knappar, tangentbord
src/audio/audio.ts    Motorljud + effekter (Web Audio)      music.ts  mp3 med crossfade
src/data/leaderboard.ts  Topplista: LocalStore (nu) / SupabaseStore (förberedd)
src/ui/ui.ts, style.css  Alla skärmar och HUD
public/audio/         Lägg musik här (se README där)
scripts/make-assets.mjs  Genererar platshållarikoner + og-bild
```

## Banor och skepp

- Banor är data i `src/game/tracks.ts` (kontrollpunkter, skala, tema `night`/`day`, ev. tunnel). Solkusten ritas med en liten "sköldpadda" (rakor, högersvängar, vänstersvängar med höjdändring). Lägg till en bana = lägg till en post i `TRACKS` + strängar i `strings.ts`.
- Topplista och bästa varv är per bana (första banan behåller de gamla nycklarna). För Supabase: lägg till kolumnen `track text` i `scores` för banor utöver den första.
- Skepp och deras värden (1–10: topfart, acceleration, styrning, skrov) finns i `src/game/shipmodels.ts`. Värdena styr fysiken i `ship.ts` (fart, grepp, vikt/knuffar).
- Smala partier: `narrowFrom()` + `mark()` i turtle-bygget, med bredd-faktor i `narrows`; väggarna och sidogränsen följer bredden.
- Hopp och hål: `jump()`/`hole()` i turtle-bygget. Hopp = vägen saknas, skeppet flyger över i en båge (kräver minst ~325 km/h, annars faller det); boostplattor läggs automatiskt före varje hopp. Hål = halva vägbredden saknas; hamnar du över den faller du och återkommer före hålet.
- Krockar: sidoknuffar efter vikt. En hård knuff mot kanten flyger skeppet ur banan; det dyker upp igen efter ca 1,5 s med skydd och blinkande ljusstråle.

## Musik

Lägg `menu.mp3`, `race.mp3`, `lastlap.mp3`, `record.mp3` i `public/audio/`. Saknas filer är det tyst för just den låten. Detaljer i `public/audio/README.md`.

## Global topplista (Supabase)
Spelet läser och skriver topplistan i Supabase (projektet `flux-zero`; URL och publicerbar nyckel ligger i `src/data/leaderboard.ts` och kan åsidosättas med `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY`). Om servern inte svarar används lokal lista och menyn visar "Bara denna enhet".

Sätta upp: öppna Supabase → SQL Editor, klistra in `supabase/schema.sql` och kör. Tabellen `scores` har en rad per enhet och bana (bästa tid). Läsning är öppen (bara namn, tid och bana). Skrivning går bara via funktionen `submit_score`, som kräver känd bana, tre tecken A–Z/0–9 och en fysiskt möjlig tid (snabbare än banans minimum avvisas). Enhets-id är ett slumpat id i `localStorage`, ingen personinformation sparas.
Begränsning: den som skickar egna anrop kan fortfarande skicka en påhittad men "rimlig" tid. Nästa nivå är att skicka med en körinspelning och kontrollera den på servern.

## Platshållare att byta

`public/icons/icon-512.png` (512×512, ogenomskinlig), `icon-192.png`, `apple-touch-icon.png`, `public/og-image.png` (1200×630). Skapade av `npm run assets`.

### Vridningar och stup
- `rolls` i bandefinitionen får banan att rulla runt sin egen axel: en hel korkskruv på Neon City, en 180°-vändning (uppochner) på Ember Canyon. Kameran och hela världen följer med, och vita/magenta varningsportar står före.
- Neon City har ett stup (cirka 27° lutning, 150 enheter ned) följt av en lång uppförsbacke.

### Blender-modeller
`tools/blender/build_ship.py` bygger skepp i Blender (headless via `pip install bpy`) och exporterar `.glb` till `public/models/`. Spelet laddar dem vid start (`loadShipGlbs`) och byter automatiskt ut den kodade modellen; materialen (`paint`, `dark`, `trim`, `glass`, `accent`, `glow`) ersätts med spelets PBR-material och lackering. Kör: `python tools/blender/build_ship.py vektor public/models/vektor.glb`.

## Väder
`src/game/weather.ts`: regnet kommer och går i slumpade faser (klart → uppbyggnad → regn → ev. åska → avtagande) med olika chans per miljö. Regnstrimmor (faller mot världens "ner"), blöt blank väg, mulen himmel/dimma, vattenspray bakom skeppen, droppar på linsen (i post-shadern), blixtar och åska + regnljud. Inställning: Växlande / Torrt / Regn.

## Loopar och mecha-banan
`TrackDef.loops` markerar vertikala loopar (turtle: `loop(r, shift, namn)` – en cirkel i lodrätt plan med sidoförskjutning så in- och utfart inte krockar). Inne i en loop bärs ramen med rotationsminimering i stället för att utgå från världens uppåt (annars vänder höger/vänster vid lodrät tangent) och tonas tillbaka till vanliga ramar efter utfarten. `Ship` klistras fast vid banan i loopar (ingen backkrön/luftfärd, `Track.inLoop`). **Titanverket** (`mecha`) har tre loopar (dubbelloop + en till), spiraler åt vänster/höger både upp och ner, en upp-och-nervänd sträcka (roll π), en korkskruv (roll 2π) och en DNA-dubbelspiral. Scenografi: jätterobotar (`buildMecha`) och kugghjul som snurrar i mitten av varje loop.

## Förgreningar (vägval)
`TrackDef.forks` ger en bana en sidoväg: en egen öppen `Track` mellan två punkter på huvudbanan. Skepp byter väg vid avfarten (`Game.stepShip`) beroende på sidoläge (`x`), `ship.fork` pekar då på sidovägen och `s`/`x` är lokala; `ship.prog` ger normaliserat framsteg för placering, varvlinje och gummiband. Huvudvägens ena halva tas bort (hål) en bit efter delningen/före anslutningen. Neon City: huvudvägen störtdyker ned i dalen (längre, två boostplattor), sidovägen är en smal bro rakt över med hopp (kortare, plattor vid inkörning och efter det smala partiet). Föremål (missil/mina/puls) fungerar inte på sidovägar ännu.

`ForkDef.mainKey/sideKey/sideHigh` styr banderoll och pilar på skyltarna, så varje vägval kan ha egna namn. **Kromspiran** (`cyber`, temat `cyber`: teal/amber, nästan alltid regn) är nattbanan med en korkskruv runt ett torn (`TrackDef.spire`), hopp, hål, en rullning och två vägval: Skybron/Schaktet (dyk vs bro) och Underfarten/Överfarten (rak lågväg med hopp vs puckel). **Solkusten** har Backarna/Viadukten (berg-och-dalbana vs rak viadukt med gap) och Tunneln/Kustslingan (trång tunnel vs bred, längre sväng med en rad boostplattor, `ForkDef.pads`).

### Spärrar (avstängda tills vidare)
Varningsrandiga block mitt på banan (enstaka, glidande grindar du måste tajma, par med lucka, slalom). Genereras med fast slump per bana på rena sträckor, aldrig nära hopp, hål, förgreningar eller loopar. Träff = snurr och kraftigt farttapp. Antalet styrs av svårighetsgraden (lätt 30 
### Spärrar (avstängda tills vidare)
Varningsrandiga block mitt på banan (enstaka, glidande grindar du måste tajma, par med lucka, slalom). Genereras med fast slump per bana på rena sträckor, aldrig nära hopp, hål, förgreningar eller loopar. Träff = snurr och kraftigt farttapp. Antalet styrs av svårighetsgraden (lätt 30 %, normal 75 %, svår 100 %). AI väjer, lätt AI missar ibland.

## Handkontroll och TV

- **Handkontroll (Gamepad API):** vänster spak/styrkors styr, A eller RT = boost, B eller LT = broms, X = föremål, Start = paus. I menyer: styrkors/spak navigerar, A väljer, B backar, LB/RB bläddrar (t.ex. skepp). Fungerar i Chrome med Bluetooth/USB-kontroller (PC, Android, Google TV).
- **TV-läge:** aktiveras automatiskt på Android/Google TV/smart-TV-webbläsare (eller med `?tv` i adressen): större text och marginal mot överscan. Pekknappar för styrning och broms döljs så fort en handkontroll används.
- Chromecast utan Google TV kan bara spegla en flik; Chromecast med Google TV öppnar sidan direkt i webbläsaren.

## Android TV / Google TV-app

`android/` är ett litet Android-projekt som visar spelet i en helskärms-WebView med egen appikon och TV-banner (syns bland apparna på startskärmen, startar i TV-läge, handkontroll fungerar, Tillbaka = Escape).

- Färdig APK (debug-signerad, för sidoladdning): `https://sinthaetic.github.io/Flux-Zero/flux-zero-tv.apk` (filen ligger i `public/`).
- Installera på Google TV: ladda ner appen *Downloader* på TV:n, skriv in adressen ovan och installera (tillåt "okända källor" för Downloader). Eller `adb install flux-zero-tv.apk`.
- Bygga om: `cd android && gradle assembleRelease` (kräver Android SDK, `ANDROID_HOME`), kopiera sedan `app/build/outputs/apk/release/app-release.apk` till `public/flux-zero-tv.apk`.
- Appen laddar sidan online, så spelet uppdateras utan ny APK.

## Spöke (ghost)

Ditt snabbaste varv på varje bana spelas in (ca 30 kB per bana i `localStorage`) och körs sedan som ett genomskinligt skepp i samma modell som du körde med. HUD visar tidsdifferensen mot spöket (grön = före, röd = efter). Spöket uppdateras automatiskt när du slår det, och är avstängt som standard; slå på det under *Inställningar → Spöke*.

## Dagens utmaning
Ett lopp per dag, samma för alla spelare utan server: bana, skepp, väder och regel räknas fram ur UTC-datumet (`src/game/daily.ts`, seedad slumpgenerator). Banor och skepp går i blandade cykler (varje en gång per cykel, aldrig samma bana två dagar i rad). Regler: vanligt lopp, tidsjakt utan rivaler, utan boost, svåra rivaler. Ett varv. Dagens globala topplista (Supabase, tabellen `daily_scores`, RPC `submit_daily`): en bästa tid per enhet och dag, med placering ("#3 av 23") och medalj efter placering (topp 10 % guld, 25 % silver, 50 % brons). Utan anslutning visas bara din egen tid. Bästa tid, dagsserie och senaste placering sparas lokalt (`fluxzero.daily`). Kör om `supabase/schema.sql` (den nya delen längst ner) i SQL Editor. Utmaningen rör inte vanliga inställningar, topplista eller spöke. Veckans utmaning kan läggas till med samma motor (ISO-veckas seed, 3 varv).
