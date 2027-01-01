# Coins and automatic model choice

Staging only. `STUDIO_COINS` in [wrangler.staging.jsonc](../wrangler.staging.jsonc) switches coins on. Production builds leave out the coin ledger, the Claude route and checkout. `node scripts/check-production.mjs --build` checks this.

## What a coin is

A coin sells for about one US cent and pays for USD 0.002 of AI (`coinMicros` in [src/coins.ts](../src/coins.ts)). The rest covers repairs, checks and failed attempts, which creators never pay for, plus payment fees, hosting and the free coins.

- The price of a request is its real AI cost in coins, rounded up, at least one coin. The highest price is held first and the rest goes back when the request ends.
- An extra question or repair that breaks off is booked at the most it can cost (`lost` in the receipt). It counts towards the shared limits and the cost limit of the game, and the creator does not pay for it.
- A failed request, an answer that Studio cannot use and an answer with an unknown cost use no coins.
- A step that ends without a confirmation uses no coins either. The coins of all its attempts go back. The plan stays paid.
- Reviews, first checks, automatic repairs and automatic rebuilds are part of the price of the build.
- Ready-made formats, the visual editor, publishing and playing need no coins. Players do not pay to talk to characters.
- Coins pay for AI on Jotcade. They cannot be paid out and are separate from the test coins in the market.

| Request | Most it can cost |
| --- | ---: |
| Small game, start to finish | 40 |
| Medium game | 250 |
| Large game | 600 |
| Quick build or one step: small, medium, large | 15, 100, 250 |
| Chat message or plan in a Creative project | 10 |
| Image, 3D model | 30, 6 |
| Hero painting, its four ability icons | 35, 20 (usually 30 and 10) |
| Titles and stories, one hero to ten heroes | 19 to 42 (usually 9 to 18) |

One chat message, plan, build, image or 3D model runs at a time for each account. Orders for heroes are counted apart, three at a time.

## Free coins and purchases

New creators can earn 1,000 coins, which is at most USD 2 of AI for each person.

| Step | Coins |
| --- | ---: |
| Welcome, after signing in with Google or confirming an email address | 400 |
| First published game | 200 |
| Each of the first ten return days | 40 |

One mailbox gets the welcome coins once. Dots and `+tags` in Gmail addresses count as the same mailbox. Only a digest of the address is kept, also after the account is deleted.

| Offer | USD | Coins |
| --- | ---: | ---: |
| 500 coins | 4.99 once | 500, no expiry |
| Creator | 12.99 per month | 1,500 |
| Pro | 29.99 per month | 3,750 |
| Studio | 79.99 per month | 11,000 |

Coins that expire are used first, then free coins, then packs. A credit bought before coins existed is worth 50 coins. Stripe products, names and amounts did not change.

[Paying for coins](coin-payments.md) explains who sells them, tax, refunds and the steps before real money.

## Which model builds the game

Studio reads the request, and the current game for an edit, and gives it a size ([src/modelTiers.ts](../src/modelTiers.ts)). The rules work in English and Romanian and cost nothing. The server makes the final choice.

| Size | Typical request | Model |
| --- | --- | --- |
| Small | One clear mechanic | Claude Haiku 5.5 |
| Medium | Several connected mechanics | Claude Sonnet 5.6 |
| Large | Many systems working together, for example an online RPG | Claude Opus 5.6 |

- A short request that a [tested base](own-systems.md) covers is small even with waves, levels or driving in it, because the base already has them.
- The size, the model and the highest price appear next to the button before a build starts, and no build costs more than that.
- When the balance is too small for the best model, Studio offers the strongest one it covers and says so. When the balance changed after the button was drawn, the server does not start a smaller model. It answers that the price changed, and the page shows the new one.
- The price on the button covers everything that one press orders. A web search before a build adds up to 25 coins. A quick build that the Creative engine writes has the price of its size, and **Fix & retry** keeps the price of the build that it repairs. A lane battle from the native engine has one size in a quick build, so the two sizes are not offered there.
- **Point and change** shows the price of the whole request, with what was discussed before and with the size that was chosen. **Manual steps** shows it for the plan, for the next step, for all steps together and for an AI copy. A retry never costs more than the page says, also when the larger model takes it over. The **AI team** names the number of requests instead.
- With too few coins for a web search, only the message waits. The other tools have prices of their own.
- Paintings of heroes hold their highest price until they are ready, for three minutes at most, also when their page was closed. When only those coins are missing, Studio says how many the paintings hold instead of offering more coins, and the button works again by itself once they are back. The server asks to wait a minute and never starts a smaller model because of them. The next step of a build that is under way waits by itself.
- In **Step by step**, the finished plan can move the build to a larger model. The creator sees the new price before approving it.
- After two failed attempts, one larger model tries the step at no extra price. When an answer is cut off because it is too long and the step cannot be split, the larger model takes over at once.
- Claude writes plans, code, checks and repairs of Creative games. Chat, runner and world edits, art, character chat and visual reviews use OpenAI.
- Without a Claude key, or when Claude refuses the key or is busy, OpenAI builds the game. Sonnet and Opus requests also allow Anthropic's own fallback to another Claude model after a refusal.
- One step may take up to 230 seconds with Haiku, 517 with Sonnet and 690 with Opus (`patience` in [server/claude.ts](../server/claude.ts)). The step runs inside one Durable Object alarm, which Cloudflare ends after 15 minutes.
- When Claude refuses a request as invalid, the AI service log holds the reason (`Claude request not started`), without the prompt or the key.
- Haiku refuses the schema of a game plan (`The compiled grammar is too large`), before anything is billed. OpenAI writes the plan of a small or medium game instead, for about $0.01. Haiku still builds small games.
- Claude reads lengths, number ranges and list sizes as advice, while OpenAI enforces them. [fitAnswer.ts](../server/fitAnswer.ts) brings a plan, a 3D arena or a maze back to its limits, so one long sentence does not lose a paid answer. A plan that is still rejected leaves the sizes of its fields in the log (`Plan rejected`).
- Claude Opus 5.6 requires 30-day data retention at Anthropic.

### A complex game

Next to the button, **Size of the game** offers two choices ([src/SizeChoice.tsx](../src/SizeChoice.tsx)). **Auto** uses the table above. **Complex game** asks for the strongest model and more code written for the idea, up to 600 coins for the whole game. In a change to an existing game the choice is called **Complex change**. Both prices are visible before the start, and the server checks them again. When the balance is too small, Studio offers the strongest model it covers.

A complex game starts from a tested base when the core of the request is what that base does: an [action](action-base.md), [puzzle](puzzle-base.md), [building](build-base.md), [racing](race-base.md), [platform](platform-base.md), [aiming](aim-base.md) or [adventure](story-base.md) game. It then has two steps. The first is the whole game on the base. The second adds the systems that only this game has, see [own systems](own-systems.md). Every other complex game is written from the start. A MOBA has an engine of its own: a request like "a game like Dota" can start from the native 3D engine with teams, lanes, towers, gold, gear and bots, in up to three steps (`prepareDesign` in [server/director/design.ts](../server/director/design.ts)). To write such a game from scratch, the planner has to quote a fact from the request that the engine cannot do. The quote is kept in the plan as `engineGaps` and shown to the creator. Original graphics, own heroes and wave size are engine settings, not gaps.

### When the review objects

After the simulator, a separate AI review reads each step. Its opinion and a measured failure are handled differently:

- A measured failure, such as a key that changes nothing, blocks the step. Up to two rebuilds follow, or three when the step can be split.
- On a step that is not the last one, a doubt of the reviewer becomes a note under "Check manually". A gap that the reviewer claims gets a repair inside the same request. If all measured tests pass and the reviewer still objects, the step is saved with a note and the next step receives it.
- On the last step the review must agree. If only the reviewer objects, one rebuild follows. Then the build pauses, names the requirement and keeps the playable draft, as described in [Unverified drafts](#unverified-drafts).

A rebuild is told which requirement the review did not find. Repairs and rebuilds that Studio starts by itself never add more than the full price of a game of that size: USD 0.08, 0.50 or 1.20. This also holds for invited testers, who have no coin limit. Only the first repair of a build can pass it, because its cost is not known in advance.

### Unverified drafts

A step can end without a confirmation: the reviewer objects, a check returns no evidence, the time runs out or the cost limit is reached. If a game ran in the simulator and broke no measured rule, the AI service returns it with the error (`carryDraft` in [server/creativeSignals.ts](../server/creativeSignals.ts)) and the queue saves it as a private version. A measured failure is never saved this way. The build then stops and names the reason, and the creator decides:

- **Keep draft** ends the step with the label "Kept unverified". The build continues with the next step, or ends. Later steps do not have to prove the kept step again. The version can be published like any draft that the creator made, but it never counts as tested.
- **Go back to v3** saves the files from before the step as a new version. It is not offered for the first version of a game.
- **Retry** builds the step again from the version before it. The first step of an automatic plan is checked again on the same files, which uses no coins.

The coins of the step go back when the build stops, whatever the creator chooses.

### The most a game can cost

One game can use at most USD 0.25, 1.00 or 2.40 of AI for a small, medium or large size (`costCeiling` in [src/coins.ts](../src/coins.ts)). Everything counts: failed attempts, repairs, rebuilds and checks, also for invited testers. The queue checks the limit before each request and tells the AI service what is left. The service shortens the longest allowed answer to fit and does not start a request that could pass the limit. USD 0.03 stays reserved for the browser review of the current step.

The limit is higher than the AI value of the coins, because repairs are free for the creator. It stays below what the coins sell for, also at the lowest price of USD 0.0073 for a coin. In the paid test of 29 December 2026, medium games with two steps cost up to USD 0.89 and large games up to USD 1.90.

A retry that the creator asks for can raise the limit by the share of one step: USD 0.09, 0.40 or 1.00. A new plan raises it by the share of a plan.

## Setting it up

1. Create a key in the [Claude Console](https://platform.claude.com/settings/keys) and set a monthly spend limit there. Run `./scripts/anthropic-key.ps1` in PowerShell and paste the key into the hidden prompt. The script checks the key for free and stores it as the `ANTHROPIC_API_KEY` secret of the staging AI service.
2. Deploy the AI service, then the site, as [STAGING.md](STAGING.md) describes.
3. In **Super Admin → AI & Usage**, raise the budget. The first default of USD 0.10 per day cannot hold one build. A small, medium or large step holds USD 0.31, 0.70 or 1.40 until it ends. Start with about USD 5 per day and USD 60 per month.

To go back to OpenAI only, delete the secret. To switch coins off, remove `STUDIO_COINS` and deploy the site. Balances are kept.

## Limits and reports

- Only accounts with coins count toward the shared budget. Invited testers create without coins. In **My Games → Coins** they can try the coin flow and go back.
- Free work has its own limit: USD 0.60 of failed, repair and review work for each account per UTC day, or USD 3 with bought coins.
- **Super Admin → AI & Usage → Coins** shows coins used this month, the real AI cost behind them, the cost per coin, coins that are still unused and a line for each model. Keep the cost per coin below one cent.
- An allowance of 0 in **Super Admin → Users** turns AI off for one account.

The costs of Claude builds are estimates until real builds are measured. Compare the report with the [Claude Console](https://platform.claude.com/) after the first week and adjust `sized` in `src/coins.ts`.

## Release and way back

Since 29 December 2026 staging runs v0.1.254 (AI service, `4034a009-4fd6-4c76-aa6f-6a746de4e205`) and v0.1.255 (site, `2f4148ba-3fa8-4df0-9337-e70bf118a015`), with the rules in [When the review objects](#when-the-review-objects). To undo only those rules, go back to `6a0d7f7d-386b-4e8d-959c-fbcdd5689fd9` (AI service, v0.1.252) and `10321ca7-f17e-4554-a165-b98225f2cca1` (site, v0.1.253).

v0.1.252 and v0.1.253 brought the [action base](action-base.md) and the choice of a complex game. The versions before them are `54c8fb27-55da-4dee-8b03-ee20434d1d5e` (AI service, v0.1.250) and `ea8bc067-54d4-4c00-a3e1-7e96833ea29b` (site, v0.1.251). Use them in the commands below to undo that release too. To undo the coins and open staging too, use the older versions:

Coins went to staging on 28 December 2026 as v0.1.250 (AI service) and v0.1.251 (site). The same site release opened staging without the shared login.

The versions that ran before are `84996b7b-88f6-4d42-8ca3-75b4e367916e` (site, v0.1.249) and `68931698-03a3-4225-9849-5a632d8af281` (AI service, v0.1.248 with the Claude key installed). They ignore the coin tables, so balances and purchases stay. That site asks for the shared login, which has expired. Create a new one with `npm.cmd run staging:password -- --rotate` after going back.

```powershell
npx.cmd wrangler rollback 84996b7b-88f6-4d42-8ca3-75b4e367916e --config wrangler.staging.jsonc --profile jotcade
```

```powershell
npx.cmd wrangler rollback 68931698-03a3-4225-9849-5a632d8af281 --config wrangler.ai.jsonc --profile jotcade
```

## Tests

`server/staging/coins.test.ts` runs the ledger, prices and build queue with a simulated AI service. `server/claude.test.ts` covers the Claude requests. `node scripts/coins-local.mjs` opens the screens in a browser with local answers for both providers. None of them calls a paid service.
