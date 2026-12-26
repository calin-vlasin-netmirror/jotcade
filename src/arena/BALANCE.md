# Riftbound bot balance

## What changed

The original 100 unpaired drafts ended 58–42 for Blue. Repeating those seeds with both sides of each draft gave 100–100. The initial result alone did not establish a side advantage. No team receives a health, damage, income or score handicap.

The previous update loop rotated its starting unit but nearly always visited lower-numbered hero seats first whenever the pivot fell outside the ten hero seats. The new loop also alternates direction, mixes the tick pair to avoid periodic attack synchronization and changes phase with the seeded combat RNG. Marching offsets now depend on each side's formation slot. Neither feature reads the score.

Razorfin won only 28% of his 114 appearances in the initial paired sample. The bots often spent their only escape dashing onto the first creep or under a tower. They now reserve the dash for hero engagements and retreat. Razorfin has 940 base HP, a 115-power Siphon and a 5-second Siphon cooldown. Cinder has 825 base HP. Sable's base attack fell from 48 to 44 and Rain of Glass power fell from 336 to 288. Authored hero overrides still take precedence.

A hero kill now pays each recipient according to the level gap between that recipient and the fallen hero. A difference of at most one level keeps the old bounty. Each additional level changes gold by 10% and XP by 12, capped at four steps in either direction. The same formula applies to both teams. Selling items and the base shop prices are unchanged.

A pilot with improved escapes had 72 clock decisions in 200 games. To keep late matches moving, creep damage to buildings increases linearly during the second half, reaching twice its initial value at the time limit. From 55% of the clock onward, the first melee creep in each wave prioritizes nearby structures and gains extra health, reaching 4.5 times its normal wave health at 90%. Bots focus exposed structures with a friendly wave after 60%. The wave size is unchanged and cores retain tower protection. The clock still uses the normal objective score.

## Reproduction

Run from the project root with installed dependencies. The Node script bundles the same simulation entry point as Studio. The `--baseline` option replaces just the pre-tuning lines in memory using [the baseline fixture](baseline-lines.json). The fixture checks the expected lines before applying them. No Git checkout, deployment, network access or OpenAI credits are needed. The commands evaluate the default 5v5, three-lane, ten-minute arena.

```sh
node src/arena/paired-balance.mjs --baseline --pairs=100 --verify
node src/arena/paired-balance.mjs --pairs=100
node src/arena/paired-balance.mjs --baseline --pairs=100 --first=1001
node src/arena/paired-balance.mjs --pairs=100 --first=1001
node src/arena/paired-balance.mjs --baseline --pairs=50 --first=2001
node src/arena/paired-balance.mjs --pairs=50 --first=2001
npx vitest run src/arena/engine.test.ts src/arena/balance.test.ts
```

Each pair starts with the same bot roster and post-draft RNG state. The second leg swaps heroes between opposing seats on the same lanes, preserving their spawn positions under 180-degree rotation. The authored map stays in place. Hero positioning, subsequent decisions and random draws can diverge once the simulation starts. The first command compares the summary, per-hero totals and a digest of the ordered match results with [the original report](paired-report.json).

These are paired bot samples. Hero appearances share teammates and opponents, so a hero's match win rate reflects lineups and lane placement. The first two seed blocks informed changes. Seeds 2001–2050 were left out of tuning and run after the gameplay code was frozen. All samples are offline. Human players, other arena settings and network delays require separate playtests.

## Results

Each row uses matched seed blocks before and after the changes, with both sides of every draft. Team names below are Blue and Red in that order. The duration is the mean simulated time rounded to a second.

| Seeds | Games per version | Wins before | Wins after | Clock before | Clock after | Mean before | Mean after |
| --- | ---: | --- | --- | ---: | ---: | ---: | ---: |
| 1–100 | 200 | 100–100 | 92–108 | 39 | 35 | 375 s | 441 s |
| 1001–1100 | 200 | 112–88 | 109–91 | 40 | 42 | 389 s | 440 s |
| 2001–2050, held out | 100 | 55–45 | 58–42 | 26 | 21 | 425 s | 456 s |
| All samples | 500 | 267–233 | 259–241 | 105 | 98 | ≈391 s | ≈444 s |

The 500 games per version represent 250 distinct seeds. Blue won both legs of 56 pairs before tuning and 59 afterward. Red won both legs of 39 pairs before tuning and 50 afterward. In the remaining pairs the same lineup won both sides. Overall Blue win share moved from 53.4% to 51.8%. The held-out sample still leaned Blue. Red got the first hero kill in 272 of 500 current games, up from 247. The script credits Blue if both sides score during the first scoring tick. The observed changes are insufficient to establish competitive parity.

The clock decided 19.6% of current games compared with 21% before tuning. The mean duration increased by approximately 53 seconds. Across all sampled rosters, Razorfin's deaths fell from 2,352 to 1,376 over 260 appearances. His win rate rose from 27.7% to 40%. Across 276 appearances, Sable's win rate fell from 60.1% to 56.2%. Silica won approximately 61% of current appearances. On held-out drafts, Razorfin won 18 of 40 games and Sable won 40 of 62. Those open outliers and the first-kill split warrant further human testing before ranked balancing.

### Result digests

These SHA-256 digests cover the ordered per-match summaries emitted by the evaluation, including hero stats and objectives. These are checks for deterministic reproduction, independent of local CPU performance.

| First seed | Before | After |
| --- | --- | --- |
| 1 | `65475ffcfddb71ba00535c25eea9f9e4169d04e87a5626cd157b4bcced1fa698` | `fc629251aac3c92ceaebbe3635e8f53355ce1fa4750e211f1bc4c32876ef6300` |
| 1001 | `66f89daf7d91928a8e8c20ae8a34696d815a92cfb190c92765cbfe9233835eb9` | `83d516034dce43728292befc86f26b45dcf10042823a82e5d02f1f6031f5fb54` |
| 2001 | `545243d5e574b8ed43c04bee1f92c8c6bb51861de1b4770762f1443a7857323f` | `bc39a73cb0c75c5bf6d1804aa16345dccb8d0c10bd3ba47a547caabdf442cddc` |
