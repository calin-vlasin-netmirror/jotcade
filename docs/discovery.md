# Finding a game and starting one

## Design decisions

[Poki](https://poki.com/) places search and category choices close to the first games. Explore now puts the query beside the page title on wide screens and directly below it on phones. Press `/` to search and `Escape` to clear the text. Searching for `padure @mia 2d` can match a Romanian title, a creator and a format together.

[itch.io’s HTML5 directory](https://itch.io/games/html5) provides filters and ranking options. Jotcade groups these under **Filters**, including **Remixable** for public templates or eligible creator releases. A creator’s permission to remix still comes from the server. Profiles and results can be linked with **Copy link**. The link contains the current public search, creator, view, filter and sort choices. Campaign parameters and URL fragments stay local. Personalized **Following** and **For you** views have no copy action.

[CrazyGames](https://www.crazygames.com/) keeps featured games and returning-player navigation together. Jotcade leads with the playable Frostveil feature on staging and places the daily challenge alongside it when space permits. Searching removes unrelated challenges. A challenge uses a game already in the listing and does not increase the count. Empty ratings are omitted. The public listing shows four curated demo tiles. Older unlisted titles remain reachable through existing play links.

Home keeps **Create game** for a review and a quick preview. **Open in Studio** or `Ctrl/⌘ + Enter` transfers an idea without triggering generation. **Undo example** restores the creator’s previous text and format. Studio receives a selected FPS maze as `fps`, while **Auto** overrides a stale preference from the previous project. If tab storage is blocked the prompt stays available for manual copying. Each Home demo tile also links to its editable template. The **Build a MOBA** link on Frostveil opens the arena workspace.

## Visual and loading checks

The following positions are approximate CSS pixels measured from the top of full-page Chromium screenshots. The local fixture used a signed-out session, a Petal Post daily challenge, and no community releases. The figures describe placement in that fixture. Account state, font settings and live content affect the layout.

| Viewport | Frostveil before | Frostveil after | First tile row before | First tile row after |
| --- | ---: | ---: | ---: | ---: |
| 390 × 844 | 655 | 341 | 879 | 663 |
| 1440 × 900 | 706 | 311 | 872 | 517 |

The original Frostveil illustration remains available to the game. The catalog delivers a 480 or 960 pixel wide WebP (39,724 and 131,914 bytes respectively) in place of the 2,902,274 byte PNG. Four smaller demo images weigh 55,582 to 67,350 bytes each. The original HD covers remain available for higher pixel densities. Regenerate the checked-in variants with `node scripts/discovery-covers.mjs` after replacing source art. The separate script uses Sharp. Regular application builds consume the checked-in files.

Home loads the game preview, project controls, account forms and pricing on demand. Demo tiles use static images. Community games can load their own rendering code. Measurements with no published releases therefore represent a lighter page than a catalog containing custom games.

## Verification

- Run `node node_modules/vitest/vitest.mjs run src/discoveryBrowse.test.ts` for URL handling, matching and filters.
- Build the local app, then run `node node_modules/@playwright/test/cli.js test e2e/discovery.spec.ts e2e/layout.spec.ts e2e/flows.spec.ts e2e/frostveil.spec.ts e2e/preview.spec.ts`. The discovery suite runs a local staging-mode client with intercepted API calls. It checks account layouts, retry, keyboard navigation, sharing, template eligibility, late-arriving games and handoff data. No OpenAI generation is involved.
- On a deployed build also verify image decoding in the browser. The Worker must serve hashed WebP assets under `/assets/` as well as the original files under `/brand/`. A staging profile should allow the same-origin read request `POST /api/player/discover` with only `{"action":"feed"}`. Blocking it exercises the activity failure path.
