# Music, sounds and impact

Everything here is computed in the browser. There are no audio files, no AI calls and nothing new in a saved game, so older games get it too.

## Music

[score.ts](../src/creative/score.ts) writes the music of a game from its own words. The title and the goal choose one of eleven genres, in English and Romanian. When they say nothing, the backdrop decides. The genre sets the scale, the chords, the instruments and the pace. The title is the seed of the melody, so two space games do not share a tune and one game always sounds the same.

A program still controls the energy with `music('calm'|'drive'|'battle', intensity)`. A change of energy continues the tune. The Audio Studio works as before.

[band.ts](../src/creative/band.ts) plays the notes with at most 22 voices, a light echo and a compressor. Late notes are dropped, never queued. All eleven genres were rendered in Chrome at three levels of energy: the loudest peak is 0.23 of full scale, so nothing clips.

## Sounds

Hits, shots, steps, glass and sparks have a body of filtered noise, and a repeated sound varies a little. `boom`, `swing` and `click` are new for programs.

## Impact

[feel.ts](../src/creative/free/feel.ts) already gave each sprite and model a burst when it disappears, a shake after a hit and points that rise. A sound that a program places in its world, such as `sound('boom', x, y)`, now leaves a burst there as well, and a blast shakes the camera longer. A won game ends with confetti. Reduced motion in the system settings turns all of it off.
