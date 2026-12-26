# Remix Pearlbound without an account

Open [Pearlbound on staging](https://staging.jotcade.com/try#pearl) or select **2D Pearlbound** in the Playground. The poster shows the actual opening frame. Pick a current, a boost recharge time and a reward per pearl. **Play your version** starts a fresh dive.

Tap a pearl or use the arrow keys. Return up to three pearls at once to the boat at the top. Press Space or tap Boost to dash through jellyfish. Deliver all five pearls before your air runs out.

**Stop & edit** returns to your settings. **Reset** restores the original game. Switch to **3D Northlight Keeper** and back to compare games without losing your choices.

## Keep a remix

- **Copy remix link** shares only the three preset choices. A friend starts a fresh game. If browser clipboard access is blocked, copy the link from the field that appears.
- **Download project** produces an editable Creative project file. Both the link and the file are available to guests.
- **Sign in to save** opens account access. You still need to click **Save to My Games** to create a private draft. If the signed-in account changes, check the new destination before saving. Nothing is published automatically.

Google sign-in returns to `/try`. The same tab uses session storage to recover the selected Pearlbound link. With storage disabled, copy the link before leaving the page. The link works independently of browser storage.

## Link and test details

`/try` opens Northlight Keeper. Its existing four-part links, including `/try#reef.Pearl.45.6`, still select a 3D flight. `/try#pearl` selects the original dive. For example, `/try#pearl.Strong.36.100` selects a strong current, 36 ticks between boosts (1.2 seconds) and 100 points per pearl.

| Option | Allowed presets |
| --- | --- |
| Current | Calm, Rolling, Strong |
| Recharge at 30 ticks per second | 36, 72, 108 |
| Pickup points | 20, 50, 100 |

Only these values can select an edition. The original gameplay code and play checks ship with the site. The [balance controls](creative-balance-format.md) apply the chosen numeric settings locally.

Run `npx vitest run src/tryDive.test.ts` to replay the four original checks on all 27 combinations. With `PLAYWRIGHT_BROWSERS_PATH=0`, run `node scripts/reef-playground-local.mjs` for Pearlbound and `node scripts/playground-local.mjs` for Northlight Keeper. The browser tests use isolated local Vite and simulated account and save responses.
