# Audio Studio · stage 72

Audio Studio works in programmable Creative 2D and 3D games. Open **Audio Studio** from a game in Studio. Set the default mix, then enter a stage number to customize a world. An override copies the default at creation and remains independent until you reset it. Worlds use the number passed to `stage(n)`. You can keep up to 16 overrides across stage IDs 1–256.

## Try a mix

- “Adaptive music and rain ambience in world 2”
- “În lumea 1 pune muzică liniștită și ambianță de pădure. În lumea 2 pune muzică de luptă și sunete de vânt.”
- “Music 55%, effects 80%, rain ambience 30%”
- “Pune voci în română.”

**Try mix** parses sound settings locally. **Listen** plays an eight-second sample with moving effects. **Preview changes** creates a reviewable project edit. Save it in Studio to keep it. The mixer spends no API credits and never publishes a project. Studio chat handles supported short mix edits locally. Requests for missing game logic or dialogue use the normal generation flow.

**Follow game** uses the script's music decisions. **Adaptive** plays a calm theme until a pickup, jump or engine cue increases the pace for three seconds. Shots, hits or alarms raise intensity for four seconds. Each stage shifts the key and phrase. Active timers follow simulation ticks. Stage changes reset intensity. **Off** silences the score for that mix.

## Game scripts

An example update script can use the following cues. Replace the event conditions with the ones for your game.

```js
if (i.pressA) {
  sound('coin', s.x, s.y)
  emitEvent('npcVoice', 'Welcome![[ro]]Bun venit!')
}
if (i.pressB) {
  stage(2)
  sound('alarm', 4, 2, -7)
}
```

- Two coordinates use the 960 × 540 screen. Three use world coordinates relative to the camera at the moment of the cue. Cues without positions stay centered.
- Emit a dialogue line once as text of up to 160 characters including optional language segments. Pick **Player language** for translated lines or set a language for a fixed script. Text remains available with game audio muted. Speech requires a matching installed local voice and a browser supporting speech synthesis. Missing voices fall back to captions. There is no cloud voice or voice cloning.
- Each rendered frame carries at most one effect and one line, including coalesced updates and both seats of a Creative duo game. The audio event queue is transient. Rejoining a save skips historical sounds.
- Audio starts after a user gesture. Game mute and pause suspend playback and stop ambience and local narration. The effects exclusion also suppresses ambience and speech. The music exclusion suppresses every soundtrack style.

Mixes use a bounded numeric header in the draw script, after the optional palette. They add no media URLs and do not affect the deterministic save key. A session caches at most six three-second mono ambience loops. Each game limits simultaneous oscillator voices to twelve. The synthesizer uses Jotcade's original procedural Web Audio score and effects.

## Verification

Run `node node_modules/vitest/vitest.mjs run src/creative/audioDesign.test.ts src/creative/sound.test.ts src/creative/free/game.test.ts server/programAudio.test.ts server/staging/duo.test.ts` for simulator, mixer, generation and co-op checks.

Run `node scripts/audio-studio.mjs` with Playwright Chromium installed to exercise mobile and desktop mix edits. The script blocks external network traffic, checks both rendered PCM channels and saves screenshots under `local-report/audio`. Reported setup time covers scheduling the first cue and creating a loop, excluding the browser's offline render time.
