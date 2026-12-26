# Game releases and player saves

## Results on 21 December 2026

Site Worker version `42fb5fe6-9e57-4d85-8b79-80a1af5878cf` deployed to [staging](https://staging.jotcade.com/explore). The private AI Worker was unchanged.

| Check | Result |
| --- | --- |
| TypeScript, build and Vitest | Passed, 96 tests |
| Playwright regression suite | Passed, 31 scenarios |
| Local Worker integration | Passed, including administrator suspension of a player and denial of paid generation |
| Live Studio and player flows | Passed, including two rollbacks, one start across devices, guest recovery, import, conflict and deletion |
| Live demo and administration | Passed, including mobile controls, cross-device sync, creator denial and zero AI generations |

The device checks use isolated browser contexts with phone and tablet viewports. See the local fixture captures for [release history](release-mobile.png), [phone recovery](player-mobile.png) and [tablet synchronization](player-tablet.png).

## Creator workflow

**Versions** retains the recent Studio edit history. **Releases** lists archived publications with private notes, the original revision, time, compatibility and starts. Publishing snapshots a tested revision. An update keeps the existing game link when its visibility stays the same. A visibility change or unlisted link replacement applies the existing privacy rules.

- Preview a release privately and compare it with the draft or another release.
- Restore a release as a fresh draft, or duplicate it into a new private project with an independent identity.
- Roll back a live game after confirmation. This validates the chosen snapshot and appends a numbered publication. It preserves the working draft, current visibility, URL and aggregate starts. A stale release number prevents a second editor from rolling back a newer publication.
- Moderation and withdrawal still prevent new guest access. An archived release does not create a public URL.

The SQLite upgrade assigns an opaque game ID and an initial release to each game already live. Old publications that were never recorded cannot be recovered. Older starts without a release remain in the total. All release snapshots survive the rolling draft cleanup while the project exists.

## Player workflow

Guests can play without an invitation or an account. [Explore](https://staging.jotcade.com/explore) and individual play pages offer public player login. The same credentials work for invited creators. A login on a public play page grants player access only. Signing in through the protected creator area enables creator features. Super Admin still requires separate verification.

On a published runner or built-in level, pause and choose **Save & exit**. The player also records a checkpoint every 300 simulation steps, on pause and when the round ends. Reopen the game and choose **Continue game** then **Resume**. A finished or lost run keeps a personal best. Starting a new run replaces the previous checkpoint on the next save. Studio previews never count as plays and do not create player saves.

Local progress uses IndexedDB and a short localStorage journal for interrupted writes. Storage can be cleared or denied by the browser. A local save is specific to the browser and site. The game still needs a connection to load a published release. There is no offline installation.

- Guests choose whether to import their current local run after signing in. The anonymous copy stays separate on that browser.
- A signed-in player should wait for **Saved to cloud** before switching devices. An interrupted sync keeps its local copy where storage is available. Use **Retry sync** to retry.
- When two devices change the same save, **Keep this device** and **Use cloud save** show both checkpoints. The server compares the expected revision in a transaction. Device clocks never decide which run wins.
- Each profile has a pilot limit of 500 game and rules combinations. A player-only account can be removed from the player menu with its password. Deleting an account removes its cloud saves. A new registration with the same name gets a different ID.

## Compatibility and future multiplayer

A round has an ID and runs on a specific release of a stable game. The gameplay compatibility key includes the course settings, seed, engine version and save schema. Names, descriptions, artwork and link changes preserve the slot. Different rules start a separate slot, keeping the earlier one available when the original rules return. If a course changes mid-run, the current browser can finish that run. An incompatible cloud write is rejected and the client retains its local copy. New starts recheck publication.

Version 1 of the runner checkpoint encodes the inputs affecting movement and jumping. The server replays these against the live configuration to validate a personal save and recalculate the score. The format is not evidence of human play and carries no competitive or payout authority.

For live multiplayer, a future room should pin the game ID, release, engine, rules and seed for all participants. Use a separate room Durable Object and an authoritative simulation for each match. Reuse the fixed 60-step runner and replay validation for testing. Do not run room traffic through the shared Studio store. Matchmaking, network synchronization, room recovery, load testing and competitive verification remain future work.

## Verification

- `npm run check` builds the static app, exercises logic and Worker storage, then plays browser scenarios on desktop, phone, tablet and Firefox.
- `npm run staging:test` builds the real Workers and exercises local HTTPS fixtures for publishing, release history, restoring compatible saves, cloud conflicts, player permissions and Super Admin.
- `npm run staging:studio` temporarily publishes a fixture on staging and verifies creator and guest flows. Includes a player account and a check that continuing a round across devices counts once.
- `npm run staging:players` checks saving and importing a run on the built-in runner with isolated phone and tablet browser contexts. The live tests clean up their own accounts and never request AI generation.
