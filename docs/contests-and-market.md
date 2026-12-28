# Contests and the public market

Both areas run on staging only. Payments use test coins or the Stripe sandbox, so no real money moves. The production build answers 404 for these routes and `npm run check:production` verifies it.

## Game formats

`/kits` offers ten finished formats: catch, match three, quiz, lane dash, pairs, stack tower, glide, brick breaker, quick tap and long trail. Change the title, look, accent color, objects, difficulty, length and goal, then play the result at once. No account or AI request is needed.

- **Open in Studio** saves a normal Creative project, with every script editable.
- **Download** creates one HTML file that plays offline.
- **Run a contest** starts a contest with the current options.

The code is in `src/kits`. A format is a function that turns options into a Creative project. The options are stored in the first line of the script, so a saved project can be changed again from `/kits/<format>?project=<id>`.

## Contests

An organiser creates a contest at `/campaigns/new`. The game is a format, one of the organiser's published games, or a game with a contest licence. The public page is `/c/<name>`. It works without an account, and other websites can place it in a frame from `/embed/c/<name>`.

| | Free | Creator | Pro | Studio |
| --- | --- | --- | --- | --- |
| Contests running at a time | 1 | 3 | 10 | 30 |
| Players in each contest | 100 | 1,000 | 10,000 | 50,000 |
| “Made with Jotcade” link | Yes | Yes | No | No |

These limits are in `contestPlans` in `src/campaigns/spec.ts`. In open test mode every invited creator has the Studio limits, see [Open to everyone](STAGING.md#open-to-everyone). An account keeps at most 150 contests, ended ones included. A contest that was taken down does not use up the plan, and an entry the organiser has hidden does not use up a player place.

### What the server checks

The browser sends the recorded controls of a round, never a score. The server plays the round again with the same project and random seed and stores the result it gets. It refuses rounds that are incomplete, reused, sent to another contest or faster than real time. A new player cannot enter with the exact controls of somebody else. Later copies and repeated email addresses are marked for the organiser.

An answer can get lost on a bad connection, so both steps are safe to repeat. A checked round waits two hours for the player's name.

One network address can have 66 minutes of recorded play checked per minute (`replayBudget`), and can take at most half of the player places of a contest per day. People who share the Wi-Fi of a shop or school therefore still fit.

The server cannot prove who played or detect every automated player. Watch the leading rounds under **Results** before announcing a winner. Quiz answers are part of the game file, so do not use a quiz for a valuable prize.

### Personal data

Email is off, optional or required, as the organiser chooses. Names and addresses are shown to the organiser only, apart from the leaderboard name. Players can remove their own entry, also after a contest was taken down. Ninety days after a contest closes, a scheduled job deletes names, addresses and recorded rounds. The organiser is responsible for the rules, the prize and local law. Jotcade contests rank skill and have no paid entry or random draw.

### Moderation

Players can report a contest. Reports appear in **Super Admin → Reported**, where an administrator dismisses them or closes the contest. A closed contest is offline for everyone and the organiser keeps the results. A contest also goes offline when its source game is blocked, its licence is refunded or its organiser is suspended. Its pictures go offline with it. The block follows the project itself, so unpublishing, renaming or deleting the game does not bring the contest back. Only an administrator who restores the game does.

## Public market

`/market` lists every active offer without an account. Visitors can search, filter by type or price, sort, open a product, play the game and see a seller's page at `/market/by/<name>`. The endpoints are `POST /api/market` and `GET /api/market/<id>`. They are read only, limited per address and return no project ids, scripts, prompts or notes. A guest view does not count as a store visit.

**Buy** opens the product in **My Games → Marketplace**, which keeps the existing payment, refund and library rules. See the [marketplace guide](marketplace-31-32.md). **Sell your work** opens the listing form.

### Contest licence

A contest licence lets the buyer run the exact listed version in any number of contests, without receiving the project files. The game must be a single-player Creative 2D or 3D program without map scenes. The buyer owns a playable copy, so the licence continues when the creator updates the game, stops selling it or deletes it. A refund ends it, and a block of the game suspends it.

## Check it locally

These commands use temporary local databases. They contact no outside service and need no keys.

```powershell
npm.cmd run build:staging
npx.cmd wrangler deploy --dry-run --outdir .tmp/worker --config wrangler.staging.jsonc
npx.cmd wrangler deploy --dry-run --outdir .tmp/worker-ai --config wrangler.ai.jsonc
npm.cmd run test:market
```

`test:market` changes, plays and downloads a format, then plays a complete contest as an organiser, a phone player and a player on another website. It repeats the contest with lost answers, an expired round, a second tab and a takedown. It then lists, finds, plays and buys products, and runs a contest with a purchased licence. Screenshots are saved in `.tmp/formats`, `.tmp/contests`, `.tmp/contest-edges` and `.tmp/market`.
