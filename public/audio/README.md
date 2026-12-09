# Musik

Lägg dina mp3-filer här (de laddas av `src/audio/music.ts`). Saknas en fil spelas ingen musik för den låten – inget kraschar.

| Fil            | Används när                         | Loopas |
| -------------- | ----------------------------------- | ------ |
| `menu.mp3`     | Meny, kalibrering, nedräkning       | ja     |
| `race.mp3`     | Varv 1–2                            | ja     |
| `lastlap.mp3`  | Sista varvet                        | ja     |
| `record.mp3`   | Målgång med nytt rekord / topp 10   | nej    |

Nu finns alla fyra: `race.mp3`, `menu.mp3`, `lastlap.mp3` (Suno) och `record.mp3` (fanfar).

Tips: använd musik du har rätt att distribuera. Gör loopar sömlösa (klipp på takt). Håll filerna under ~3 MB var för snabb start på mobil.

## Slumpad spellista
Menyn, loppet och sista varvet delar en pool av låtar (`menu`, `race`, `lastlap`, `track6`). Vid varje byte av sammanhang (meny → lopp → sista varvet → meny) dras nästa låt ur en blandad kö: alla spelas en gång per runda och samma låt kommer aldrig två gånger i rad. `record.mp3` är fanfaren och spelas alltid vid rekord. Lägg till en låt: lägg filen här och i `FILES`/`POOL` i `src/audio/music.ts`.
