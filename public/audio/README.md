# Musik

Lägg dina mp3-filer här (de laddas av `src/audio/music.ts`). Saknas en fil spelas ingen musik för den låten – inget kraschar.

| Fil            | Används när                         | Loopas |
| -------------- | ----------------------------------- | ------ |
| `menu.mp3`     | Meny, kalibrering, nedräkning       | ja     |
| `race.mp3`     | Varv 1–2                            | ja     |
| `lastlap.mp3`  | Sista varvet                        | ja     |
| `record.mp3`   | Målgång med nytt rekord / topp 10   | nej    |

Nu finns: `race.mp3` (Suno track 1), `menu.mp3` (Suno track 2) och `lastlap.mp3` (Suno track 3). `record.mp3` saknas ännu.

Tips: använd musik du har rätt att distribuera. Gör loopar sömlösa (klipp på takt). Håll filerna under ~3 MB var för snabb start på mobil.
