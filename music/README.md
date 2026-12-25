# The music

Three original tunes, one for each language of the game. The melodies stand in `tunes.py`, in the notation folk musicians use (a small part of ABC).

| | |
|---|---|
| English | **The Last Feather Hornpipe.** A sailors' dance in G major with a turn into E minor, in the dotted step of an English hornpipe. Whistling, fiddle, recorder, mandolin, clarinet, ukulele, guitar, squeezebox, bass, a tabor, and bells as morris dancers wear them. |
| Danish | **Fjerhopsa.** A hopsa in D major for accordion and fiddle, the way they take turns at a Danish folk dance. Its trio in G belongs to clarinet and harp, and a part in B minor leads back. |
| Persian | **Reng-e par.** A reng, the dance that closes a Persian suite, in 6/8 and in Bayat-e Esfahan on D. Its sixth note is a koron, about a quarter tone below B; the second part rises into Oshshaq. Santur, tar, oud, kamancheh, ney, tombak and daf. (Written, *reng* and *rang*, colour, are the same word in Persian, so it is also "the colour of the feather".) |

Each tune is a loop of a minute and a half. What still rings at its end is folded onto its beginning, and the file holds a quarter of a second of the other end on either side, so the game can go round without a gap.

`./make.sh` plays, mixes and packs everything again.

- `score.py` reads the notation, `english.py`, `danish.py` and `persian.py` are the arrangements, and `band.py` holds what the first two share.
- `recorded.py` plays notes on recorded instruments, bent to any pitch in between.
- `strings.c` and `synth.py` make the rest from nothing: the inner strings of the santur, tar and oud, the whistling, all hand drums and bells, and the room.
- `mix.py` puts the players together, `encode.py` makes the MP3 files in `public/music/`.

The melodies, the arrangements and the code are under the MIT License, like the game. The recorded instruments come from the MuseScore General SoundFont, also under the MIT License; see `public/music/CREDITS.txt`.
