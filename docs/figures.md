# 3D models to order

**3D models** in Studio makes a figure from words, from a child's drawing or from a photo of a toy, and puts it in the game. The figure can walk, run, jump, strike, cast, cheer and fall right away. It is there for Creative 3D games, for arenas (up to three heroes) and for the older 3D games with model slots. Art direction and Art Studio open the same window.

## How a model is made

The AI does not write triangles. It writes a short list of shapes, one line of text for each (`src/figures/recipe.ts`):

```
tube leg1 #e8762c path 8,38,18,5.5 8,20,18,4.2 8,6,19,4 fade #4a2a1c mirror
eyes head #4a2a12 at 7,68,44 size 7,9,4
```

- `shapes.ts` and `build.ts` turn the lines into one shaded body. Loose parts are pulled to their neighbour, eyes and mouths are pressed onto the face.
- `moves.ts` finds joints from the part names (head, arm, leg1 to leg4, wing, tail, wheel) and works out the moves for two legs, four or more legs, wings, wheels or none.
- `model.ts` makes the same data that the model library uses, so a figure is drawn like any library model. First person games and the older 3D games get a version with six joints and flat colors.

A recipe is 2 to 6 KB. It is stored as an asset of the kind `figure` and built again in the browser of every player.

## The request

`server/staging/figures.ts` handles `POST /api/artwork` with `slot: "figure"`. `figureGuide.ts` holds the instructions and three worked examples, which are tested.

- **Standard** uses the medium model and costs up to 70 coins. **Detailed** uses the large model and costs up to 150 coins. Only what was used is charged, and nothing when no model comes out.
- **Change** sends the recipe with the wish and gets the whole recipe back as a new model.
- Words and pictures go through the free content check first. A picture that cannot be checked is not sent.
- The browser makes a picture at most 1,120 pixels wide and sends only its pixels. It is passed on once and never stored. For a photo of a real person the AI answers with a reason instead of a model.
- Lines that cannot be read are left out. A model with fewer than two good lines, or without a visible body, counts as failed.

## In the game

- A kind that the game draws (`model('wolf', …)`) gets an own model through the artwork slot `figure-wolf`. It comes before the library and before a model chosen by hand.
- Heroes and enemies of the seven bases are often drawn from simple shapes. The window then writes `models` into the description of the game (`src/bases/place.ts`), for example `{"@hero":"knight"}`. The hero is drawn as the library knight, and the slot `figure-knight` replaces that knight. Without the asset people see the knight. Taking the model back restores the game exactly.
- An arena uses its three model slots and `modelSlots`, as Art Studio does. `src/arena/frostveil/figureHero.ts` draws the hero from its recipe with all its joints. The arm goes back while the match prepares a blow and comes down when it lands. A new model is no change of the rules, so records and rankings go on.

## Checks

`npx vitest run src/figures server/staging/figures` tests shapes, moves, the request and the replacement in every 3D sample of the bases. `scripts/figures-local.mjs` goes through the window in six kinds of games, in English and Romanian, on a computer and on a phone, with a fixture in place of the AI.
