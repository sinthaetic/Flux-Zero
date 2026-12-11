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
