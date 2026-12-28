# Release: formats, contests and the public market

Branch `v2-marketplace`. Nothing here is deployed until someone runs the commands below. They publish to the staging site only. Production keeps contests, the market and payments closed.

## Before deploying

1. The branch starts from local `main`, which has nine commits that are not on GitHub. Pushing the branch publishes those too.
2. The site and the AI service both contain fixes. Deploy the AI service first, as [STAGING.md](STAGING.md) describes.
3. New database tables are created on the first request. Existing accounts, games and orders are not changed. The previous version ignores the new tables, so it can be deployed again if something goes wrong.

## Commands with public notes

```powershell
npm.cmd run staging:deploy:ai -- --note "Fixes for saved edits and generated games."
```

```powershell
npm.cmd run staging:deploy -- --note "Ten ready game formats that you can change, play, download and open in Studio." --note "Brand contests with scores checked on the server, a leaderboard and results for the organiser." --note "A public market with product pages, seller pages and contest licences." --note "Many fixes in the player, Studio and the marketplace."
```

## After deploying

- Open `/kits`, change a format and play it.
- Open `/market` in a private window, without an account.
- Create a short contest at `/campaigns/new`, play it on a phone and check **Results**.
- Open **Super Admin → Reported** and confirm that the page loads.

The full description is in [contests-and-market.md](contests-and-market.md).
