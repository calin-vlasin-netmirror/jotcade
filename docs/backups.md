# Backups and restore

Two protections with different jobs.

| | Undo markers | Daily copy |
| --- | --- | --- |
| What it is | Bookmarks into Cloudflare's own 30-day history of the database | A separate, readable copy of the database and the images |
| Where | `ops/<store>/recovery-*.json` in the image bucket | `jotcade-backup-staging` or `jotcade-backup-production` |
| Helps with | A bad change or deletion in the last 28 days | A lost or damaged database, a deleted image, a move to another place |
| How often | Every 6 hours | Every night, 00:00 to 06:00 UTC, or later that day after a missed night |

Code: `server/staging/backup.ts`. The schedule is the site Worker's existing one.

## What a copy holds

- `db/<store>/<time>/part-*.jsonl.gz`: all tables, 8 MB of text per part, each with a SHA-256 digest. `manifest.json` is written last. A folder without it is an interrupted copy and is never used.
- `art/`: every image and 3D model file. Only new ones are copied each night.
- Not copied: sessions, one-time email links, owner unlocks, attempt counters and the short buffer of unfinished downloads. After a restore everyone signs in again with the same password or Google.
- Not covered: running matches, the AI service's request counters, Stripe and email providers.

A database under 8 MB of text is copied in one step and is an exact picture of one moment (`exact`). A larger one is read in steps while people work. A row that refers to something deleted meanwhile is left out at restore and counted.

Copies are kept for 30 days, and the three newest always. An image that a creator deletes leaves the copy after 30 days. The privacy policy has to say so.

The bucket is private and in the same Cloudflare account. It does not protect against losing the whole account. For that, download a copy to another place from time to time.

## The rehearsal

Once a week, and after any failed one, the schedule fills a separate empty object (`RecoveryDrill`) from the newest copy on the same servers, compares every table's row count, opens every saved game version, checks that every image is present, then erases it. The object has no application code, so it cannot repeat builds, emails or payments. The result is on the owner's Overview page.

## Restoring for real

Ask the owner first. It replaces everything people did since the copy.

1. Pause AI and take the site offline. Write down the time and the version.
2. If the damage is recent, prefer an undo marker. See [operations](operations-26.md).
3. In a maintenance build with no public address, call `restoreCopyOffline` from `server/recovery.ts` inside the store, with the copy's name and the confirmation text `REPLACE <store> WITH <time>`. It saves an undo marker first.
4. Copy missing images from `art/` in the backup bucket to the image bucket.
5. Delete again the accounts that were closed after the copy was made. Compare payments with Stripe.
6. Sign in, open a private draft and a public game, check a balance, then open the site.
