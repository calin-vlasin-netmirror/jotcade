# Release: formats, contests and the public market

Branch `v2-marketplace`. Deployed to staging on 28 December 2026 as v0.1.248 (AI service) and v0.1.249 (site). The commands below publish to the staging site only. Production keeps contests, the market and payments closed. The next release is in [Coins and automatic model choice](coins-and-models.md).

## Before deploying

1. The branch starts from local `main`, which has nine commits that are not on GitHub. Pushing the branch publishes those too.
2. The site and the AI service both contain fixes. Deploy the AI service first, as [STAGING.md](STAGING.md) describes.
3. New database tables are created on the first request. Existing accounts, games and orders are not changed. The previous version ignores the new tables, so it can be deployed again if something goes wrong.

## Commands with public notes

```powershell
npm.cmd run staging:deploy:ai -- --note "Studio searches the web only when you ask for it. Everyday words such as play online no longer start a search."
```

```powershell
npm.cmd run staging:deploy -- --note "Ten ready game formats that you can change, play, download and open in Studio." --note "Brand contests with scores checked on the server, a leaderboard and results for the organiser." --note "A public market with product pages, seller pages and contest licences." --note "Many fixes in the player, Studio and the marketplace."
```

## Going back

The versions that ran before this release are `c1e5d897-71a1-49b3-a722-3d8054b52e8c` (site, v0.1.247) and `2fcb1de6-c969-4f2c-aebf-1b56a83cbe72` (AI service, v0.1.246).

```powershell
npx.cmd wrangler rollback c1e5d897-71a1-49b3-a722-3d8054b52e8c --config wrangler.staging.jsonc --profile jotcade
```

```powershell
npx.cmd wrangler rollback 2fcb1de6-c969-4f2c-aebf-1b56a83cbe72 --config wrangler.ai.jsonc --profile jotcade
```

## After deploying

- Open `/kits`, change a format and play it.
- Open `/market` in a private window, without an account.
- Create a short contest at `/campaigns/new`, play it on a phone and check **Results**.
- Open **Super Admin → Reported** and confirm that the page loads.

The full description is in [contests-and-market.md](contests-and-market.md).
