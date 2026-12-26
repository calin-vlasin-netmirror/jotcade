# Live arena matches

## Playing with other people

Publish an arena as public or unlisted. Open the play link and choose **Private room** to host a game. Share **Copy invite** with the other players. They can also enter the 12-character room code on that release’s play page. The host chooses **Start match**. Empty seats become bots.

**Quick match** looks for players on the same game and release. Guests use a separate casual queue. Signing in enables rating-based matching. A lobby starts as soon as it fills. At 20 seconds from the oldest lobby’s creation, the server fills vacant seats with bots. Joining an existing lobby can shorten the wait.

### How matching and ratings work

**Rankings** offers **All time** and a monthly UTC season. Season ratings use the same signed-in, balanced-team settlement and Elo formula as the all-time ladder. Each player starts each new month at 1,000 independently. The server uses the settlement month and writes both ratings in one transaction. Only all-time ratings affect opponent selection. Monthly history starts with this feature and does not backfill previous matches.

- New accounts start at 1,000 points for each published release. StudioStore looks up each rating using the active session. The server ignores client-supplied ratings, identity claims and timestamps. Guests have no ladder entry.
- An account begins within 100 points of its own rating. After 5, 10 and 15 seconds the range grows to 250, 400 and 550 points. Every participant must fit every other participant's current range. A recent arrival keeps their own narrower window.
- Among the oldest 64 potential lobbies with space, the service prefers the smallest total spread, then the oldest lobby. A waiting group can move together to an older lobby as the ranges widen. A few seconds before the deadline the server stops merging groups to allow the new connections to complete. Players can therefore still face bots if their closest opponents arrive late.
- At launch the server balances the number of humans, then minimizes the rating difference across possible team assignments, using baseline strength for each empty seat. Seats may move at this point. Network latency, hero counters and parties are outside this matching rule.
- Only Quick matches with the same positive number of signed-in humans on each side count for ratings. Any bots in these matches are distributed evenly. Odd human counts, guest matches, private rooms, practice and solo games are unranked. A mid-match disconnect leaves the original participant responsible for their team result. A player removed or suspended before scoring invalidates ranked settlement for everyone in that match.
- The top 30 leaderboard is release-specific. The server compares the two teams' mean player ratings with the Elo formula and a K factor of 32. A win awards 1–31 points, a loss deducts the same amount down to a floor of zero. Equal teams play for 16 points. A player's own rating and change appear after a successful settlement. Repeated outcome submissions cannot award points twice.

If the connection drops, leave the tab open while it retries. To rejoin manually, use the room code in the same tab for a guest, or with the same account for a signed-in player. Keep the original game release available. A bot controls a disconnected seat while other people continue playing. When the last player disconnects the room stops stepping until a player returns.

Use **Watch** with a room code to see play with a 15-second delay. Spectator seats are limited to eight per room. After a match ends, use **Replay** with the same code for a local 2× replay. A code and its replay expire six hours after room creation. New connections require a current published link to the same release. Unpublishing a game closes admission. Players already connected to a match keep its pinned rules.

## Protocol and trust boundaries

- The site accepts an admission request at `POST /api/arena` from its own origin. The browser sends only the slug, mode, hero, optional room code and a random guest token. The Studio database resolves the actual published game and the signed-in player from the session. Creator drafts, private chat and API keys stay outside match objects.
- Each match runs in its own SQLite-backed Durable Object, addressed by a random room code. The server issues a single-use WebSocket ticket valid for 20 seconds. The upgrade uses the same origin and an unexpired ticket. The browser never receives another player's account identifier or seat credential. Treat an unlisted game URL, room code and any socket handshake logs as sensitive.
- A socket has exactly one server-assigned player seat or a read-only spectator seat. The server runs ten fixed simulation steps per second. It validates one control intent per seat per tick, including movement, targeting, spells and purchases. The host can start a private lobby. Clients cannot set scores, time, health, resources or winners.
- Team views are filtered by fog of war before calculating network deltas. Spectators receive delayed full views. The final state is visible to everyone. Collusion between accounts and automation of valid controls remain possible.
- Each principal can reserve only one pending seat per game release. Reservations last 6.5 seconds. Waiting room sockets renew their leases once per second. Leaving a lobby frees a reservation. A room may hand its group to another room over a transfer message. A second socket must authenticate again and claim the reserved slot. After a Quick match the server checks the result against the authenticated lineup recorded at launch. Queue control, lineup and result operations are server-only. Rankings are for staging evaluation and have no financial value.
- A checkpoint and an input log are written together every five seconds and on player disconnect. A host interruption can lose up to five seconds of progress. A completed replay streams the pinned spec, original seed, hero choices, bot substitutions and validated inputs back to the browser. Replays do not include account names, guest credentials, or chat. The simulation version is pinned in the room and replay. After an incompatible tuning update an older match cannot resume or replay. Increment `ARENA_ENGINE` when deterministic simulation rules change.

## Operations and cost

Deploy the site through the existing staging wrapper. The `arena-v1` entry in `wrangler.staging.jsonc` adds the SQLite-backed `ArenaRoom` class alongside the existing `StudioStore`. The `ARENA` binding remains private. The first startup creates the registry and ladder tables. No extra public endpoint, API key, R2 bucket or manual SQL command is needed. Keep the migration history when deploying changes. See [Cloudflare's Durable Object migration guide](https://developers.cloudflare.com/durable-objects/reference/durable-objects-migrations/).

These live sockets use the standard active WebSocket API. While a socket or timer keeps the object awake, Cloudflare can meter duration as well as requests and storage. Review [Cloudflare's Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/) and usage metrics before wider release. Simulation uses no runtime OpenAI calls. The following controls bound individual room work.

- Up to ten players and eight spectators per match. A waiting private lobby closes after five minutes. A live game pauses and disconnects all sockets after three minutes without valid player input. Room data is removed by an alarm after six hours.
- Admissions are capped at 90 per IP per minute, including up to 12 create or queue requests. Each room permits 32 outstanding tickets. Input messages are capped at 320 characters, 40 per socket per second and four queued actions per seat. Slow sockets are closed if their send backlog exceeds 512 KiB.
- Matches last up to the configured time limit of 45 minutes of simulated play. There is no fleet-wide cost limiter. Test traffic from different regions and monitor saturation, bandwidth and costs before production.

## Tests

Run `npx vitest run server/staging/arena.test.ts` to exercise the real local SQLite objects and WebSockets in Miniflare. The tests cover controlled admissions, fog, reconnect, delayed spectators, replay, rankings, idle shutdown, invalid commands and a room with ten concurrent clients. They also verify separate pools, mutual search widening, transfer between waiting groups, team balancing, rating spoof prevention, duplicate reservations, expired seats and rating changes. The test worker alone can seed ladder values or fast-forward a match.
