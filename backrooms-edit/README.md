# LEVEL 0 — Backrooms TikTok-Edit

Ein 17,8-Sekunden-Edit im Format 1080×1920 mit 30 fps, komplett prozedural
gerendert. Es gibt kein Footage und keine Assets: Die gelben Flure, der
Teppich, die Neonröhren und die Entity entstehen in einem WebGL-Shader. Alle
Cuts, Flashes, Zooms, Shakes und Glitches sitzen auf dem Beat-Grid des Sounds
(162 BPM, erste Zählzeit bei 0,035 s, Drop auf Beat 16 = 5,96 s).

Der Sound selbst und das fertige Video liegen **nicht** im Repo, weil es
öffentlich ist. Siehe `.gitignore`.

## Aufbau

| Datei | Was |
|---|---|
| `scene.frag` | 3D-Szene: DDA-Raycaster über ein Raster aus Räumen, Wände als Boxen, Teppich- und Tapeten-Texturen, Deckenplatten mit Neonpanels, Kontakt-AO, Nebel, die SDF-Entity mit leuchtendem Grinsen, Motion Blur per Sub-Frame-Samples |
| `post.frag` | Edit-Stack: Punch-Zoom, Shake, Roll, Glitch-Slices, VHS, chromatische Aberration, Radial-Blur, Mip-Bloom, ACES-Grade, Textebene mit RGB-Split, Grain, Flashes |
| `main.js` | Timeline: 34 Shots auf dem Beat-Grid, Kamerafahrten, Licht-Events, Text-Layer, audioreaktive Effekte aus `audio.json` |
| `engine.js` | WebGL2-Pipeline (HDR-FBO → Mipmaps → Post) |
| `audio.json` | Kick-/Hi-Hat-Zeitpunkte und Hüllkurven, erzeugt von `tools/analyze_audio.py` |

## Timeline

| Beats | Zeit | Teil |
|---|---|---|
| 0–12 | 0,0–4,5 s | Camcorder-Intro, Text Wort für Wort auf Achteln: *„if you're not careful and you noclip out of reality in the wrong areas you'll end up in the …“* |
| 12–16 | 4,5–6,0 s | Break: Licht fällt aus, *„it heard you.“*, die Entity steht im letzten Licht, Dolly-Zoom und Strobe |
| 16 | 5,96 s | Drop: Weiß-Flash, **THE BACKROOMS** |
| 16–32 | 6,0–11,9 s | Sprint, Whip-Pans, DON'T / LOOK / BACK, Noclip durch Wände, Strobe-Reveal, 360°-Roll, Speed-Ramp, 600,000,000 SQ. MILES, Grinsen im Dunkeln |
| 32–40 | 11,9–14,8 s | Rote Phase: RUN, IT'S / RIGHT / BEHIND / YOU, Orbit um die Entity |
| 40–47 | 14,8–17,4 s | Flug durch den endlosen Flur, *„there is no exit.“*, Umdrehen: sie steht direkt hinter dir, Close-up |
| 47–48 | 17,4–17,8 s | Endcard **LEVEL 0**, *„you are not alone.“* |

## Neu rendern

Gebraucht werden Node mit Playwright/Chromium, Python mit `librosa`, und ffmpeg.

```
cd backrooms-edit
ffmpeg -i <sound.mov> -vn -ac 2 -ar 44100 audio.wav
python3 tools/analyze_audio.py          # schreibt audio.json (nur nötig bei neuem Sound)
python3 tools/fetch_fonts.py
python3 -m http.server 8123 --bind 127.0.0.1 &
node tools/render.cjs frames 0-532      # oder in 4 Bereichen parallel, ein Prozess pro CPU-Kern
ffmpeg -framerate 30 -i frames/f%05d.jpg -i audio.wav -c:v libx264 -preset slow -crf 17 \
       -pix_fmt yuv420p -movflags +faststart -c:a aac -b:a 192k -shortest out/level0.mp4
```

`node tools/render.cjs <ordner> 120,240,360` rendert nur einzelne Frames;
`tools/contact_sheet.py` setzt sie zu Kontaktbögen zusammen.
