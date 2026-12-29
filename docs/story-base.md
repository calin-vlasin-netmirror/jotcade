# The adventure base

A request for an adventure, a small RPG, a detective story or a quest can start from a finished engine in [src/bases/story](../src/bases/story/index.ts). The model invents the world, the people, what they say, the quests and the things, and adds one small rule. It does not write movement, conversations, the bag, enemies or saving.

| The base has | The model chooses for each game |
| --- | --- |
| 2 to 6 places that open with the story: open country, towns, rooms, long corridors | Their names, order, ground, colours, edges and what stands there |
| Up to 8 people who talk, with a portrait and pages of text | Who they are, their voice, their wishes |
| 2 to 10 quests: bring, beat, meet, answer | Titles, texts, the order, rewards, extra quests |
| A bag, things that lie there, are gathered, dropped, given or made | Up to 10 things and 4 recipes, and what a clue reveals |
| No weapon, blade, bow or magic; 4 kinds of enemies, 4 kinds of bosses | The hero, the enemies, the boss, a companion |
| The view from above in 2D and in 3D | The view and the palette |

**Names instead of numbers.** The model refers to places, people and things by name. `mendStory` in [storyBoard.ts](../server/director/storyBoard.ts) finds them, repairs small slips and adds what a story needs to be finished, for example a quest for the boss.

**A story can always be finished.** [world.ts](../src/bases/story/world.ts) opens the gates in the order of the main quests and lays out every place so that all of it can be walked. `conflict` refuses stories that could never end, such as a thing that is needed before somebody gives it. [pilot.ts](../src/bases/story/pilot.ts) then plays the whole story with the same buttons as a person. When it loses, the base makes the game a little easier and tries again.

**Progress is saved.** The player of Jotcade stores a running game every 20 seconds and on pause. **Continue game** opens it at the same place with the same bag.

**When the base is used.** `storyFits` in [baseWords.ts](../src/director/baseWords.ts) offers it for a new game whose words name an adventure, quests, clues or people to talk to. The planner can refuse it, for example for turn-based fights, farming with seasons, visual novels or endings that branch. A complex game uses it for its first step, see [own systems](own-systems.md).

## Changes without AI

The **Balance** tab changes the hearts, the second chances, the strength of the hero and the enemies, and how long gathering takes.

## Tests

`npx vitest run src/bases/story server/director/baseChoice.test.ts` covers the examples in [storySamples.ts](../server/director/storySamples.ts), each finished by the test player in several arrangements and never by a player who does nothing. No test calls a paid service.
