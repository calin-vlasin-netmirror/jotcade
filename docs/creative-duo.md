# Rooms for playing together

## Hosting a session

Publish a Creative 2D, 3D or FPS game as public or unlisted. Open its play page and choose **Play together**. Choose one of the ways to play that the game offers. Send a friend the invite link or the 12-character code. Both players may be guests. A guest keeps a seat in the same browser tab. An account keeps its seat across devices. Two people sharing the same account should use separate guest sessions instead.

The host starts each round. Both players can pause or resume. Leaving pauses an active game until both seats are occupied and a player resumes. The room keeps the score across rematches. To rejoin, use the invite or paste the code into **Play together** on the same release.

## Rooms for two to four friends

Every published 2D or 3D game made in the Studio opens a room for up to four players. No account is needed to join.

| Mode | Games | What happens |
| --- | --- | --- |
| **Play as a team** | Tested bases `platformWorld`, `waveAction`, `storyWorld` | Everybody has their own hero in one world. Friends share the goal, and a hero who falls comes back sooner when somebody stands close. |
| **Race on one track** | Tested base `raceTrack` | Everybody drives their own vehicle on the same track. The first across the line wins the round. |
| **Challenge friends** | All other 2D and 3D games, and the bases above too | Everybody plays the same game alone at the same time. The first to win takes the round, then the most points. A round lasts ten minutes at most. |

The host is the first seat that is online. The host starts a round with two or more players and can start a rematch. A round goes on when somebody leaves. Their hero sleeps until they are back. Somebody who joins late watches the others and plays from the next round. Everybody who plays can pause and resume. Wins are counted for each seat.

The room sends keys, never pictures or positions. In team rooms the server puts the keys of all seats together for every tick, and each browser computes the same world from them. Every 90 ticks the server adds a fingerprint of its own world, and a browser that differs asks for a fresh copy. In a challenge every browser plays its own run and the server replays the keys, so points and wins come from the server. `src/creative/free/exact.ts` rounds the results of trigonometry and powers in rooms, so Chrome, Firefox, Safari and the server get the same numbers.

`src/bases/party.ts` turns the saved data of a tested base into a game for several heroes, with the game's own mechanic, colours and keys. Before a team room opens, the server tries the game with two and four players. A game whose own mechanic only works for one player is refused with a hint to choose **Challenge friends**.

A request such as “a co-op platform game” or “kart racing for two players” may use these bases, because all players do the same. Different roles, one keyboard for two or more than four players still need a custom game. The words are in `src/director/baseWords.ts`.

Checks: `npx vitest run src/bases/party.test.ts server/staging/group.test.ts server/staging/duo.test.ts` and `node scripts/studio-duo.mjs --friends --gpu`, which opens up to four browser windows, leaves, returns and pauses.

## Rooms for two

Co-op controls depend on the project.

| Format | Player 1 | Player 2 |
| --- | --- | --- |
| Existing Creative 2D or 3D project | Shared movement, pointer and actions | Shared movement, pointer and actions |
| Creative project with dedicated partner input | Primary controller | Independent partner controller |
| Creative FPS | Move, jump, interact | Aim, fire, reload |

The FPS co-op mode shares one character. Versus gives each player independent control of an identical run, including all FPS controls. The first to finish or the last surviving player wins. A simultaneous finish compares scores and can end in a draw. These races have no direct damage between players.

Use the preset signals during a round. In the lobby, while paused or between rounds, type a party message of up to 160 characters. **Hide chat** disables the local chat display and stops microphone capture. The chat keeps six messages in the current browser session and clears on partner disconnect. The server relays each message only to the two connected sockets. One chat message or signal is allowed every 1.5 seconds.

### Custom rules for scripted 2D and 3D games

Open **Beacon Rush** in the Developer examples, publish the draft and choose **Play together → Custom rules**. Send the invite link to another player. Each controls a robot in the same arena. Hold a beacon alone for half a second to claim it. A standoff moves the beacon. First to four wins, or the leading player wins after a minute. In solo preview the second robot follows the active beacon automatically.

To build your own rules in Studio, try “Make a two-player rescue mission. One player pilots a scout, the other controls a shield. Give each a separate camera and show individual rescue counts. Both win when the last survivor reaches the ship. Provide an AI partner for solo play.”

The server runs the published scripts once per simulation tick for both players. The lobby shows **Custom rules** when a project reads `i.customDuo`. This mode is available for scripted 2D or 3D projects. The dedicated FPS format uses its separate multiplayer modes. In a game with custom rules, **Co-op** shares the solo controls and **Versus** races two separate solo runs.

| Script API | Behavior |
| --- | --- |
| `i.customDuo` | True from initialization through draw in a custom room. Keep a playable solo branch for preview and ordinary play. |
| `i`, `i.partner` | P1 and P2 controls, including independent press edges, pointer positions and taps. Both act on the same game state. |
| `i.viewer` | 1 or 2 while drawing for that player, 0 during simulation and solo play. Use it for camera position, labels and HUD. |
| `score(n)` | Shared score until individual scores are emitted. |
| `emitEvent('duoP1', n)`, `emitEvent('duoP2', n)` | Set a player's score during update. Each value persists between events and is bounded to 0–999,999,999. |
| `win()`, `lose()` | Team victory or defeat, counted separately from competitive rounds. |
| `emitEvent('duoWinner', n)` | End a competitive round during update. Use 1 for P1, 2 for P2, 0 for a draw. An explicit winner takes priority over a team outcome that tick. |

After a custom match, **Watch replay** repeats both players’ inputs from your perspective in your own browser. The other player can watch separately. A rematch replaces the recording. The room stores the two control streams with its checkpoint until replacement or expiry. Only seated players can request the recording, and only after the match ends. It contains no chat, voice or account identifiers. Both players can reconstruct the shared world from those inputs, so avoid games that require persistent secrets. Replay playback cannot submit a score.

In the Studio test editor, run `duo right/idle 35, idle/idle 15: p1 >= 1` on Beacon Rush. The first player moves right for 35 ticks while the second stands still. After 15 more ticks the check expects P1 to have captured a beacon. Use a slash between controllers, a plus between simultaneous buttons and a comma between steps. Each test may span up to 300 ticks. Test individual scores with `p1` or `p2`. Check competitive outcomes with `winner1`, `winner2` or `tie`, shared outcomes with `win` or `lose`, or verify continued play with `running`. The `draw` check verifies both views contain visible graphics.

### FPS duels

On a published Creative FPS, choose **FPS duel**. Each player controls their own movement, aim, jump, weapon and reload. The server adapts the opening scene, retains static cover and lights, drops single-player scripts, NPCs, gates and objectives, and chooses two separated positions on a connected floor. A small fallback map handles scenes without enough room. The server projects a rival into each player's view and masks coordinates behind cover. A hit deals 25 damage. A knockout ends the round. After 120 seconds, remaining health decides. Simultaneous knockouts and tied health can produce draws. All shots, ammo, movement and cover intersections resolve on the server.

### Skirmish

Choose **Skirmish** for a bonus real-time strategy match on a dedicated battlefield. This mode works on Creative 2D, 3D and FPS releases. It uses a common tactical map and rules independently of the creator's scripts. Cyan starts on the left and coral starts on the right. Select a squad type or all troops, then tap a destination. Reinforcements follow the same rally point. Scouts move quickly, rangers shoot at distance and heavies absorb damage.

Each army starts with three troops, 60 energy, a defended headquarters with 500 health and room for 14 troops. Energy recovers by three per second up to 120. Each power node held uncontested adds three more per second. Training has a one-second cooldown. Every deployment and movement order is checked on the server. Orders are one-shot and limited to at most ten per second. Attacks resolve together. Destroy the opposing headquarters or lead on headquarters health after three minutes. Destroyed unit value breaks ties.

### FPS Cup and seasons

Open **FPS Cup** on the same published FPS. One signed-in player creates a private cup, then shares its tournament code. Three other accounts sign in and enter that code. **Refresh bracket** shows the entrants, opponents, completed rounds and available match. **My latest cup** restores the most recent bracket. Until the fourth player joins, an entrant can withdraw and the organizer can cancel. Tournament entry makes the username visible to entrants and completed results appear on this release's monthly leaderboard.

The server shuffles the four entrants, assigns two simultaneous semifinals and books the final for their winners. Each assigned seat requires its own authenticated session. Either assigned player can start once both are connected. Draws require a rematch. Leaving temporarily pauses play. A disconnected player may restore the same seat before the cup expires. The bracket closes 45 minutes after creation. An absent player can prevent completion and unfinished brackets award no titles. There are no automatic forfeits, prizes or payments.

Only the room service submits results through a private binding. StudioStore checks the release, roster, plausible damage and timing, and settles a match at most once. A finished bracket updates titles, wins and games played for all four players. The month of creation in UTC determines the season. Leaders sort by titles, then match wins, then username. Repeated games against colluding players and automated valid inputs remain possible.

### Optional voice

Private Duo sessions offer **Invite to voice**. Both current seats must agree before Jotcade requests microphone access or relay credentials. Declining an invitation never starts capture. **Turn off voice & mic** stops the call for both players. The game sound button only controls game effects. Voice is unavailable during FPS Cup matches.

Choose a connection policy before accepting.

| Policy | Behavior |
| --- | --- |
| Automatic | WebRTC tries a direct path using Cloudflare STUN and, when eligible, Cloudflare TURN. A direct call may expose IP addresses to the other participant. Two guests can use STUN and direct voice. |
| Relay only | Both participants use relay candidates exclusively. The other participant does not receive direct ICE candidates. Cloudflare sees the connecting addresses. If relay credentials or connectivity are unavailable the call stops. |
| Direct only | No external STUN or TURN requests. Use with trusted players who can connect directly. The other participant may see your address. |

If either player requests **Relay only** or **Direct only**, that policy applies to both seats. Conflicting explicit policies prevent a call. The UI shows the selected candidate path and round-trip latency when the browser makes those statistics available. A transient media disconnection gets one further connection attempt with existing credentials. When TURN is available this retry uses the relay. A new game socket needs fresh consent.

Only audio SDP is accepted over the room socket. Jotcade stores neither audio nor session descriptions. The other player can still make their own recording. Hiding chat or leaving the page stops local audio and closes the call. Closing voice, revoking permission, replacing a socket, leaving a room or expiring a lease also releases capture. A late microphone response after cancellation is stopped immediately.

### Relay operations

Set **TURN_KEY_ID** and **TURN_KEY_API_TOKEN** as secrets on the staging site Worker. Use the Cloudflare Realtime TURN key ID and its key-specific secret. Keep administrative credentials separate. These secrets stay server-side. See [Cloudflare Realtime TURN credential generation and revocation](https://developers.cloudflare.com/realtime/turn/generate-credentials/) and [supported ports and pricing](https://developers.cloudflare.com/realtime/turn/). TURN traffic may incur usage charges.

At least one seat must have authenticated with an account at room admission. A guest paired with an authenticated player is eligible. One internal object in the existing DUO binding limits new credential pairs across rooms. Each participating account may request six pairs in ten minutes and 30 per hour, with a minimum 2.5-second interval. A shared ten-minute threshold of 360 participating account entries protects the service. Counters contain only hashed seat identifiers and timestamps and age out after an hour. The room independently permits four voice starts per 30 seconds.

After mutual consent the server creates a different credential for each socket. Their lifetime is at most ten minutes, shortened for expiring rooms. Calls renew at eight minutes with fresh ICE negotiation and the existing microphone stream. On disconnect or withdrawal the server requests immediate revocation. Revocation is best effort and the provider enforces expiry even if that request fails. The temporary credentials are bearer credentials. A copied grant can be used outside the app until expiry or revocation. Keep usage alerts on the Cloudflare TURN key. Only published Cloudflare STUN/TURN endpoints are accepted, including TURN over TLS on TCP 443. Firewall policy can still block calls.

### Voice checks

- `npx vitest run server/staging/duo.test.ts server/staging/duoTurn.test.ts src/creative/duo/voice.test.ts` exercises consent, authenticated and guest relay eligibility, credential separation, provider failure, expiry, rotation and cancellation using local fixtures.
- `node scripts/duo-voice-local.mjs 16` connects 16 local rooms through Miniflare with a simulated provider. The reported p95 values cover issuing and distributing test leases and relaying signaling, excluding internet latency and real media.
- `node scripts/duo-voice-silent.mjs` checks the browser UI and a WebRTC negotiation with empty tracks and hardware permissions disabled. It writes no audio samples.
- `node scripts/duo-voice-probe.mjs --local` exercises direct ICE with a data-channel ping, using local staging builds. `--isolated` uses the isolated Duo builds. Both operate locally.
- The explicit `--staging` probe uses one temporary creator and unlisted release on staging. It requests two real relay credentials, requires two selected relay candidates and sends a data-channel ping. The `--staging-stun` variant checks guest-only STUN configuration and permits a direct local path. Both delete the temporary account on exit. They never request a microphone or generate audio. Passing these probes verifies transport, not audibility or connectivity from every network.

## Creating for co-op

In Creative 2D or 3D, ask the builder to use independent co-op controls for a second character. For example, try “Make a two-player rescue game where the first player moves the boat and the second aims a light. In solo mode automate the light.” Use the partner fields in the game editor when a project needs independent controllers.

```js
s.boatX = clamp(s.boatX + (i.right - i.left) * 4, 25, 935)
if (i.paired) {
  s.lampX = clamp(s.lampX + (i.partner.right - i.partner.left) * 6, 25, 935)
} else {
  s.lampX = s.boatX
}
```

For projects without custom rules, Co-op supplies independent controllers when the project references `i.partner` or `i.paired`. Normal solo play and Versus have `i.paired` set to false. Without partner references the two sets of buttons are combined, with player two taking pointer priority during a tap. The game may require its own solo fallback. Joining a room does not overwrite solo progression or submit a ranking.

## Operations and tests

The `DUO` binding uses a SQLite Durable Object per private code. The existing site deployment applies the additive `duo-v1` migration. Admission requires the current published release, same-origin requests and a short-lived one-use upgrade ticket. Joining a different release or claiming a third seat fails. Guest tokens and account identities stay outside the room messages.

The room runs the validated game and computes outcomes from the players' controls. The browser draws the returned frames using its existing renderer. The simulation runs at 30 steps per second with up to 15 streamed frames per second. A frame above 96 Ki characters stops the session to bound output. The server limits client traffic to 50 messages per second per socket and at most three queued inputs. A slow socket with a backlog above 512 KiB closes. Input limits reduce direct state tampering and rapid command bursts. They cannot prevent automation of valid controls.

The server checkpoints progress every five seconds, on pause, on disconnect and at the end of a round. After two minutes without control changes it pauses the game. The waiting and paused socket timeout is five minutes. Rooms and checkpoints expire two hours after creation. A newer release closes new admissions to the older one. The standalone multiplayer checkpoint is separate from solo cloud saves. Multiplay uses Cloudflare compute and network traffic, without additional OpenAI calls.

Run `npx vitest run server/staging/duo.test.ts server/staging/duoCustom.test.ts` for local Worker, WebSocket and replay tests. With the local staging bundles available, run `node scripts/studio-duo.mjs` for two guest Chromium contexts on desktop and a phone-sized viewport. It uses local temporary games and tests invitations, text and preset messages, play, rejoining and resuming in all three Creative formats. Run `node scripts/duo-custom.mjs` for a separate Beacon Rush round that exercises custom results and private replay playback.

The optional `--staging` switch runs against `https://staging.jotcade.com` only. It creates one temporary creator with five unlisted example games and removes that account after the run. No AI generation endpoint is used. The browser test declines a voice invitation and never requests microphone access. Run `npx vitest run src/creative/duo/voice.test.ts` for simulated permission denial, consent withdrawal and track shutdown.

Run `node scripts/duo-cups-local.mjs 6` for simultaneous local FPS cups. The script runs entirely inside Miniflare with ephemeral accounts and a simple map. It opens both semifinals for each cup together, submits controls, waits for the verified final pairing and checks the resulting champions. Frame timing measures local dispatch and rendering payload delivery. It excludes real-network latency and cannot establish Cloudflare capacity.
