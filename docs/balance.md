# Balancing a game with test players

**Balance** in Studio plays a game many times on the maker's own computer and then offers settings. It calls no AI, uses no coins and sends nothing anywhere. A change is always a preview first, like every other edit.

## Games of the seven bases

- `src/bases/testers.ts` turns the robot of each base (`pilot.ts`) into a person: keys arrive late, hands sometimes stay where they are, some throws and answers are wrong. There are beginners, average and good players. The same seed always plays the same game.
- `src/bases/level.ts` holds the search. The maker chooses Easy, Normal or Hard, which means 92, 75 or 50 percent of the test players should win. Twelve players try the game as it is. When it does not fit, two ways to change it are searched (for example the enemies or the player), each with the settings from `quick.ts` that belong to it. The search moves all settings of a way together, by at most about three times, and stops when the share of winners is within 13 points.
- A game that is also won by somebody who does nothing is never called fine.
- In puzzle games the test players know the answers. They only show whether time, moves and tries are enough, and the window says so.
- `src/creative/AutoBalance.tsx` is the window, `src/creative/robots.ts` and `level.worker.ts` run the players on up to four processor cores (`src/creative/pool.ts`).

A game qualifies when its base still recognises it (see the seal in `src/bases/common.ts`).

## Arena games

**Arena editor → Balance → Find settings** looks at two things (`src/arena/studio/tune.ts`):

- **Match length.** When more than a quarter of the matches reach the time limit, weaker towers and cores or a later limit are tried. When matches are over almost at once, stronger towers and cores.
- **Heroes.** Every draft is played twice with the sides swapped. From the results a small regression tells how much each hero adds to a team, whatever the company. Heroes that stand out get all of their winning numbers changed by one factor: health, damage, their growth, and the power of abilities. The search looks again, learns how far the heroes really moved, corrects, and stops.

The offer for heroes is checked with drafts that the search has not seen, played by both the old and the new version. It is only shown when the differences between heroes shrink by at least 15 percent. The ten slots for changed heroes are respected.

Bots are not people. Both windows say so.

## Checks

`npx vitest run src/bases/level.test.ts src/arena/studio/tune.test.ts` tests the searches with players who win by a known rule, and one real game of every base. `scripts/map-editor-local.mjs` opens both windows in a real Studio on a local site, in English and Romanian, on a computer and on a phone, applies an offer and reads the saved game.
