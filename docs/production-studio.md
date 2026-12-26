# Production tools on staging

See [Studio and discovery pilot](studio-21-25.md) for the extended Creative limits, visual interactions, demo remix kits, insights, competitions, sponsorships and creator plans.

Start in [Studio](https://staging.jotcade.com/studio?mode=creative). All examples use original games. Test accounts can generate and play games privately. Publishing remains a separate creator action.

| Stage | Working workflow | Boundaries |
| --- | --- | --- |
| 12 · Projects | Three core files, 32 reusable modules, targeted AI patches, private pinned briefs and versioned scenes | 120,000 source characters per project within 136,000 encoded bytes. The interpreter limits execution and exposes fixed APIs. |
| 13 · Art | GLB and embedded glTF, PBR textures, skeletons, expression variants and mouth timing from text or local WAV | Motion uses a single expression without phoneme tracking. The saved model contains no source audio. No automatic face capture or photorealistic reconstruction. |
| 14 · Worlds | Revisitable scenes and sectors, streamed terrain, steering, pathfinding, 2D and 3D rigid bodies, suspension and currents | State follows the saved run. Creative 3D streams generated height fields. No globally shared world or general 3D fluid solver. |
| 15 · Editor | FPS floor plan, 3D transform controls, grouping, undo and redo. [Visual layout](../src/creative/free/README.md#place-visual-props) adds moving objects, pickups, hazards, goals, counters and portable layouts to Creative 2D and 3D. | Interactions use 2D taps or point-to-ring checks in screen XY or world XZ. Validate the player coordinates before saving. Layout exchanges are asynchronous. |
| 16 · Team | Nine reviewers in sequence or groups of three. Optional art review of a gameplay image. Automatic Build after successful reviews | Builds run the existing playtest and can attempt up to two repairs for distinct failure categories within one reservation. Some issues require further editing. |
| 17 · Online | Two-player modes, FPS combat, ranked seasons, private four-player cups, invitations, WebRTC voice and a strategy skirmish | The skirmish uses a dedicated map. Voice is opt-in for two seats. Cloudflare relay requires a configured server and one signed-in participant. Large-scale fraud prevention and public stress testing remain separate. |
| 18 · Presentation | Camera timelines, captions, adaptive synthesized soundtracks, gamepads, badges and language choice | Five interface languages. Authors supply alternative text for custom dialogue. No recorded orchestra or automatic translation of every game. |
| 19 · Commerce | Test ledger, daily pass progression, sponsor cards, test subscriptions, analytics and revenue splits | Payment and external ad providers are disconnected. No live money or verified creator payouts. |
| 20 · Marketplace | Templates, maps, models, logic and three types of procedural asset modules. Refund requests and checks for unchanged resale | No generic media-file exchange, independent arbitration or detection of substantially modified copies. |

## Try a release

1. Open **Tide Runner** under Creative 2D and hold Right or touch the road. The vehicle rides on suspension and crosses water. Return to a previous area to see the state you left. Inspect **Project files** and open the visual layout editor. Move a prop, then preview it before applying. See [the engine guide](../src/creative/free/README.md) for scene and sector revisions, physics, camera curves, music and translated labels.
   For 3D, try **Sky Courier** to fly across 1,800 metres of streamed landscape or **Lantern Strike** to knock down moving and stacked targets. Both examples save an editable private draft.
2. Open a Creative FPS project like **Blackout** and select **Scene editor**. Edit the map or position an object in 3D. Start from the first scene when testing rules that rely on earlier inventory.
3. In **Art Studio**, select a 3D slot. Import a GLB or glTF with embedded data. Imports allow 4 MB input, 6,000 triangles and 850,000 bytes after conversion. See the [model guide](CREATIVE-MODELS.md) for PBR atlases, weights, clips and local speech timing.
4. Choose **Team**. The standard mode shares private chat history and keeps responses there. In **Parallel review**, each reviewer reads the current saved Creative project independently. The advice is condensed into a brief. Copy it into chat, edit it and build, or enable automatic preview before running the team. You still choose whether to apply the result. Each selected role uses a metered discussion request. A build is metered separately. Stopping waits for active requests.
5. To include the game image, start a preview, open **Team**, select **Parallel review** and **Art director**, then check the box beneath the thumbnail. The site passes that JPEG to the OpenAI vision input for that review. It is absent from the project, chat, usage records and other reviewers' requests. If the canvas is unavailable, try playing the game first. Without image permission, only available brightness statistics accompany the normal project context.
6. Publish by link or publicly and choose **Play together**. Use separate guest sessions or accounts. See [Duo](creative-duo.md) for rooms, tournaments and optional voice, and [Arena](arena-network.md) for monthly ratings. In solo Creative Free, badges sync for signed-in players and use local browser storage for guests. They are cosmetic and never grant currency or rating.

## 3D checkpoint courses

Try asking for a new 3D chase game with a boat or car, a straight route, aligned gates, points per gate, a target time, and a color palette. Specify whether you want a camera introduction or adaptive music. For compatible requests, OpenAI supplies the design as structured course data. Studio converts it to normal, editable game files. Projects with other rules can still use custom programs. An existing project's subsequent edits use its scripts.

The forward simulation can catch a stationary chase camera, a persistent opaque overlay or a full-width wall crossing a clear center line. These checks sample commands for a single recognizable moving vehicle. They do not evaluate every possible 3D scene. Short single-key win and score targets can be measured from the first tick, including time spent in the introduction.

Run `node scripts/free-staging.mjs --3d --cinematic` for a metered, private generation of Solar Harbor. The creator account is removed after the test. Then run `node scripts/solar-check.mjs` to compare keyboard, held touch, idle and turning in the local simulation.

## Marketplace and store

Select **My Games → Marketplace**. Only an authorized creator can list the current public version. Choose **List**, the game, product and price in multiples of five. Confirm the applicable reuse rights. Browsing the marketplace records an impression in the test analytics. Stopping a listing removes it from sale. Publishing a different version stops sales for the old revision until that revision is made current again.

See [Creator economy and marketplace](marketplace-31-32.md) for premium editions, partner invitations, creator links, license receipts and reusable packs.

- A template or FPS map pack creates a private, editable fork including the game's maps and scripts. Original artwork, prompts and design memory are excluded.
- A **2D artwork pack** copies attached local images into Art Studio. It omits remote-only images, purchased assets and the original prompts.
- A **3D model pack** copies eligible attached models into the buyer's private art library. Locally imported meshes and new generated 3D assets have the normalized model data required to make an independent copy. Older assets stored exclusively in remote object storage are excluded.
- Logic modules copy the additional helper scripts. Separate sound, texture and animation packs copy only the named `audio_pack`, `texture_pack` or `animation_pack` module. Add them in **Project files → Reusable modules** and publish before listing. Buyers can retrieve them under **My purchases**, inspect them and add them to their own projects. Include any necessary dependencies. The license allows use in games. Relisting exact purchased scripts, maps or model copies is restricted.
- Frames and passes unlock cosmetics for a release. In **Test shop**, check in on five different UTC days to progress from Supporter to Legend. The selected cosmetic lasts for the current page. Orders and ranks persist. A sponsor card offers a one-time ten-coin test reward. Set `SPONSOR_COPY` to provide first-party campaign text. The timer does not verify a third-party impression.

Accounts start with 1,000 test coins. The creator pool earns 80% of the listed test price, or 90% for a qualifying first visit through a creator link. Partner allocations come out of that pool. The remainder goes to the simulated platform share. Orders are deduplicated by buyer and listing in a synchronous SQLite transaction. Simulating a payout marks available test earnings as settled. There are no currency conversions, card transactions or cash withdrawals. The test ledger is for staging only and has no independent audit or retention guarantees.

Open a paid test order within 14 days to request a refund. The creator reviews open requests in **Earnings**. Open cases hold test settlement. Refunding restores the buyer's test coins and reverses the share, even if this puts available earnings below zero. Licenses end on refund. Existing private work stays on the buyer's account.

**Earnings** shows test sales, game starts, signed-in store views and returns at least 24 hours apart. The offer button experiment assigns Buy or Unlock once per signed-in viewer and offer. Counts reflect store loads, including catalog loads. This is a preliminary signal. More precise exposure tracking, real delivery verification and abuse monitoring are needed before drawing business conclusions.

## Optional test subscriptions

The checkout UI stays hidden until the site has a Stripe sandbox secret `STRIPE_TEST_SECRET`, a signing secret `STRIPE_TEST_SIGNING` and `STRIPE_TEST_DESTINATIONS`, a JSON map of immutable game IDs to approved test Connect account IDs. Never put secrets in browser code or deployment notes. Only public games with active pass listings are eligible. The test membership offers an Amethyst frame for USD 5 a month with a 20% platform fee. This price and cosmetic are test fixtures.

Subscribe the sandbox webhook at `/api/billing/webhook` to the `customer.subscription.created`, `updated` and `deleted` events. The site checks the original payload, timestamp and signature before updating access. A redirect alone cannot activate a membership. Configure the customer portal for test subscription management. The integration only accepts test-mode keys and events. The test-coin ledger is independent.

## Tests

Build both Workers as described in [the environment guide](environment-studio.md). The local browser checks use temporary databases. The team test uses simulated model replies.

```sh
npm test
npm run test:studio:production
npm run test:studio:duo
npm run test:studio:modules
npm run test:creative
npm run test:free
npm run test:world:stream
npm run test:world:webgl
npm run test:world:performance
npm run test:duo:voice
```

The following stage checks use disposable accounts with unlisted games, the existing local login file and no OpenAI requests. The marketplace purchase check runs locally, so no test offer is put in front of other staging users.

```sh
npm run test:studio:production -- --staging
npm run test:studio:duo -- --staging
npm run test:world:stream -- --staging
node scripts/duo-voice-probe.mjs --staging
```

Run performance tests on an idle machine. The 32,768 m traversal times a moving tile window with in-process binary transport. It excludes internet latency. Physics timings include simulation and command generation. WebGL timings measure CPU submission and scene complexity, independently of device frame rate. The live voice probe needs a configured TURN key and exchanges a data ping through two relays. A second check, `node scripts/duo-voice-ui.mjs --staging`, exercises the actual voice controls with empty media tracks and no microphone capture.

Run `node scripts/team-review.mjs` for simulated parallel responses. The explicit `--staging --metered` switches run two real reviews and one build on a temporary private game. The test sends its own preview frame and removes its account afterward.
