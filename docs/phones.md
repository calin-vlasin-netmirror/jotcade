# Phones and slow connections

Measured on 29 December 2026 with an emulated phone, a 1.6 Mbit/s line and a processor slowed down four times.

| MOBA page | Before | After |
|---|---|---|
| Downloaded before play | 9.95 MB | 1.62 MB |
| Until nothing loads any more | 52 s | 10 s |
| Sounds after the match starts | 6.0 MB | 1.2 MB |

- The hero art is WebP. The PNG originals stay next to it in [src/arena/frostveil/art](../src/arena/frostveil/art) and are not part of a build.
- The sounds are AAC, which every browser decodes. The WAV originals stay next to them. A loop repeats its first moments at the end of the file, so the player can jump back without a gap ([audio.ts](../src/arena/frostveil/audio.ts)).
- The battle music waits five seconds, so that the match itself loads first.

## Graphics for the device

With **Auto**, a weak phone starts at Low, an ordinary phone at Medium and a strong computer at High (`startLevel` in [preferences.ts](../src/graphics/preferences.ts)). Only some browsers tell how much memory a device has. When a 3D game stays slow at its smallest picture, the graphics go one level down for that visit. A level that the player chose never changes.

Emulation does not replace a real phone. Frame rate, heat and touch still have to be checked on one.
