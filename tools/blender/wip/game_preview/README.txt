Förhandsversion av spelet med Blender-skeppen (LANS i Vektors plats, MAMMOTH).
Applicera på prototype: git apply ship_preview.patch, kopiera lans2/mammoth .gltf.json till public/models/,
bygg med VITE_BASE=./ VITE_SHIP_PREVIEW=1 VITE_SUPABASE_URL=http://127.0.0.1:9 (topplistan stängd så inga testtider hamnar i den riktiga).
Publicerad som privat artefakt, inte på main.
