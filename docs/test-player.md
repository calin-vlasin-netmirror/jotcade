# The test player

Every new game is played before its creator sees it. The goal is one real victory and one real defeat, both repeated from the start.

## Who plays

1. **Ready-made bases** (action, puzzle, build, maze, runner, battle arena) bring their own player, which knows the rules of the base.
2. **The free player** ([freePlayer.ts](../server/freePlayer.ts)) tries the controls of any other game, keeps the places that look new and continues from there. It also waits, runs into walls and holds every button, to find a defeat. It uses no AI.
3. **The written player** ([testPlayer.ts](../server/testPlayer.ts)) comes in when the free player did not reach both endings. The smallest model reads the rules of this one game and returns two short lists of statements, one that wins and one that loses. It gets a second chance with a record of what its first player did.

The written player runs in the sandbox of the game, in place of the drawing script. It can read the state and change nothing. It only signals keys and a pointer. The recorded presses are then replayed on the untouched game, and only that replay counts.

A battle arena is measured with paired bot matches. When a large map does not fit into that budget, the bots play one whole match instead ("Full match").

## What happens with the result

| Result | What it means | What follows |
|---|---|---|
| Defect | The game stops with an error, or no control changes anything. | A repair, as for any failed check. |
| Flaw | The game runs, but it is won with nobody at the controls, won by one press within 1.5 seconds, lost within 3 seconds whatever the player does, or two written players failed and the rules show why. | One repair. The first version is kept unless the new one plays better. |
| Won and lost | Both endings were reached and repeated. | Nothing. The creator sees how long it took. |
| Unsure | No proof either way. | Nothing. The creator is told that the victory was not reached. |

A request such as "one tap to win" switches off the check for a quick victory.

The written player is asked only for the last step of a new game. Edits and early steps get the free player. A failed request never stops a build.

## Games that are built in steps

A normal order is planned as one build. Only a complex order, or an explicit number of steps, has more.

The last step of such a game must prove its rules with short recipes of up to 20 seconds. A longer game has endings that no recipe reaches. Then the automatic player wins and loses the game, and that answers three questions: can it be won, does waiting lose, and does a rule that only says "won" or "lost" hold ([proofs.ts](../server/director/proofs.ts), [adjudicate.ts](../server/director/adjudicate.ts)). It never answers for a rule with a threshold or for any other effect.

## Cost

The smallest model answers, whatever the size of the game, and its tokens are on the same bill as the build. The request is marked `helper` (use the smallest model) and `spare` (the build can go on without it). When a spare request is cut off, the most it can cost goes on the bill, because a build with an unknown bill is not delivered.

## Checks

`npx vitest run server/testPlayer.test.ts server/freePlayer.test.ts server/claude.test.ts server/director/components.test.ts server/director/longGame.test.ts server/director/autoBalance.test.ts`

No test calls a paid service.
