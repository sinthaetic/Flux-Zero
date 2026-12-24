# Blender WIP – nya skeppsmodeller (används inte av spelet)

Den här grenen sparar arbetsfilerna för de nya Blender-skeppen. Ingenting här är kopplat till spelet,
och grenen ska inte slås ihop med main förrän skeppen, banorna och omgivningen är godkända.

- `build_lans2.py` – LANS (smal pil). Innehåller också de gemensamma hjälpfunktionerna (material med slitage, repor, paneler, slangar, studioljus).
- `build_mammoth.py` – MAMMOTH (tung pansarbil, nr 99), bygger på spelets Mammoth-grundform.
- `build_coast_kit.py` – SUN COAST provsträcka: väg på viadukt, räcken, pelare, klippöar, tunnelmynning, dagsljus.
- `rock_v2.py` – klippstaplar med skikt och skarpa brott (Voronoi-förskjutning + decimering).
- `build_dart.py`, `build_dart_hi.py` – tidiga skisser av LANS.
- `lans.glb` – tidig export av LANS v1.

Kräver `pip install bpy` (Blender som Python-modul). Kör från den här mappen:

    python3 build_lans2.py <utfil-prefix>            # alla vyer
    python3 build_mammoth.py <utfil-prefix> quick    # snabb förhandsvisning

## CC0-assets (laddas inte upp hit)
`build_coast_kit.py` kan blanda in riktiga texturer och en HDRI-himmel, styrt med miljövariabler:
- `FZ_TEX` – mapp med uppackade ambientCG-material i 2K-JPG (Asphalt031, Concrete034, Rock063, Metal046B)
- `FZ_HDRI` – .hdr-fil från Poly Haven, t.ex. kloofendal_48d_partly_cloudy_puresky_4k.hdr
- `FZ_HDRI_ROT` (grader, 36 för kloofendal), `FZ_HDRI_K` (styrka, 0.7), `FZ_EXP` (exponering, −0.8)
Båda källorna är CC0. Utan variablerna används procedurella material och genererad himmel.

## Skepp i miljön
`save_ship.py <modul> <ut.blend>` bygger ett skepp (build_mammoth / build_lans2) och sparar det som .blend.
`FZ_SHIPS=mammoth.blend:x:z:gir,lans.blend:x:z:gir` ställer in dem på bron i `build_coast_kit.py`.

## Väder
`FZ_WET=0..1` gör vägen våt (mörkare, blankare, vattenpölar som speglar neon), motsvarar spelets `wet`.
Regnhimmel: Poly Haven `overcast_soil_puresky_4k.hdr` med `FZ_HDRI_K=0.35 FZ_EXP=-0.6`.

## Mobilexport (test)
`FZ_TEX=<ambientCG> python3 export_mobile.py suncoast.glb` → ~52k trianglar, 30 objekt/material, ~6 MB.
`mobile_test/index.html` visar GLB:n i three.js (spelets motor) med HDRI, bloom och – med `?wet=1` –
neonspegling i vattenpölar (Reflector i 1/3 upplösning som bara ritar neonlagret). Kräver en symlänk
`three` → node_modules/three, sky_1k.hdr/overcast_1k.hdr från Poly Haven och en lokal webbserver.

## Skepp till mobil
`python3 export_ship_mobile.py ship.blend ut.glb 1024` bakar skrovet till ett atlas (färg med AO, ORM: råhet/metall)
och behåller glöd/glas som egna material. MAMMOTH ≈ 21k trianglar / 1,4 MB, LANS ≈ 9k / 0,9 MB.
Klipporna i `export_mobile.py` får nu inbakad AO.

## Lans, formen Utriggare (lans_ut)
Asymmetrisk variant av Lans, samma yttermått. Ligger i förhandsversionen, inte i spelet.
1. `python3 save_ship.py build_lans_ut lans_ut.blend` bygger modellen (skissen ligger i `variants.py`, detaljerna i `build_lans_ut.py`).
2. `python3 render_lans_ut.py lans_ut.blend hero` renderar en bild (`hero`, `rear` eller `left`).
3. `python3 export_ship_mobile.py lans_ut.blend lans_ut.glb 1024` bakar texturerna.
4. `bash pack_lans_ut.sh` komprimerar till `public/models/lans_ut.gltf.json`. Den färdiga filen ligger också här.

## Fler former: Dyk (Kestrel), Svänghjul (Mammoth), Skal (Bastion), Kluster (Shard)
Ligger i förhandsversionen, inte i spelet. Skisserna finns i `shapes_km.py`, `shapes_bs.py` och `shapes_v2.py` (även de som valdes bort), detaljerna i `build_kes_dyk.py`, `build_mam_hjul.py`, `build_bas_skal.py` och `build_sha_kluster.py`.
1. `python3 shapes_km.py dyk rear 8 560` renderar en skiss (`hero` eller `rear`).
2. `python3 save_ship.py build_kes_dyk kes_dyk.blend`, sedan `python3 rend2.py kes_dyk rear` för en bild.
3. `python3 export_ship_mobile.py kes_dyk.blend kes_dyk.glb 1024`, sedan `bash pack1.sh kes_dyk`.
Hjulen och skärvorna skärs loss i spelets kod efter läge, se kommentarerna i byggskripten.
