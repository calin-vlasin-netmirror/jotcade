# Checks before a game is public

Set by two values in the site configuration. Production does not start without them.

| Setting | Meaning |
|---|---|
| `MODERATION="on"` | Every version is checked before anyone else can open it |
| `MINIMUM_AGE="16"` | A new account needs a date of birth. Allowed: 13 to 18 |

## What happens when a creator publishes

1. The word filter in `safety.ts` stops contact details, credentials and scams. It ran before this feature too.
2. The site collects every line a player could read (title, description, instructions, names, strings in the rules, release notes) and the pictures of that version. The creator's prompt and the developer notes are left out. Each picture is checked once, up to eight at a time. Its bytes never change, so the next version that shows it uses the same result.
3. The AI Worker sends them to OpenAI's moderation service (`omni-moderation-latest`), which is free and takes text and pictures. The request carries no account, game or creator identifier.
4. `moderation.ts` compares the scores with its own limits:
   - **Nothing noticed, link only:** live at once.
   - **Nothing noticed, public:** live by link at once. It waits for a person before it joins Explore. The first link keeps working after the approval. Later clean versions of a public game do not wait.
   - **Something noticed:** this version is not live, not even by link. An earlier approved release stays online.
   - **The service does not answer:** nothing is published, and the creator is asked to try again.

The result is stored as a digest of the content with the categories, for 180 days. The content itself is not copied.

Contest texts pass the same check when a contest is published or changed. Comments and reviews pass it before they appear, and an outage does not stop those. Private reports are never checked, so a report may quote what it is about.

## Approving

Super Admin has an **Approvals** page. It lists the games that were noticed first, with the category, the score and the line. **Play game** opens a version that is not live, without the prompt. Decline asks for a reason, and the creator reads it in Studio and My Games. A declined version cannot be published or restored later. Any edit makes a new version.

The page also sets who needs an approval: every new game (default), or only what the check notices. A game published by the owner does not wait for the owner, but it is checked. Every decision is in the audit log.

## Limits

Ordinary violence is ignored because most games have fights. Graphic violence, sexual content, hate, threats, self-harm and illegal activity have limits in `moderation.ts`. Sexual content about minors has the lowest one. 3D models, sounds and pictures drawn by the rules cannot be read by the service. That is one reason for the approval by a person.

## Age

The date of birth is used once and is not stored. Someone below the limit is refused before the email address is used, and cannot enter another date for a day on that browser. Playing public games needs no account. A contest that asks for an email address always asks players to confirm that they are at least 16.

Romania set the age of digital consent at 16. A Romanian bill on parental consent below 16 passed the Senate in October 2025. Its status has to be confirmed by the lawyer before launch.

## Tests

`server/staging/moderation.test.ts`, `ageRule.test.ts`, `server/production/pilot.test.ts`, and `node scripts/admin-local.mjs` for the pages in a browser. Reports and blocks after publishing are in [moderation-26.md](moderation-26.md).
