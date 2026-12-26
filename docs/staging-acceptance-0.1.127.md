# Jotcade staging v0.1.127

## Release decision

Ready for a guided creator trial on password-protected staging. Keep public production and live payments out of this release. The scoped Studio, player and distribution tests do not measure acquisition, retention, live revenue, or production load.

## A five-minute creator walkthrough

1. Open [Pearlbound](https://staging.jotcade.com/try#pearl.Strong.36.100) or [Northlight Keeper](https://staging.jotcade.com/try#orbit.Lagoon.90.2) in a fresh tab. Change one option, play and copy the resulting link. The link contains presets only. Sign in and explicitly save a private copy to edit it.
2. In **Test game**, replay a saved route, pin it and skip a move. Check how the resulting score and final state compare with the original.
3. In **Balance**, change a reward and compare the same route before accepting. Studio also supports precise numeric changes by chat. Request an update to the final score assertion explicitly if that target should change.
4. In Creative mode, try **Import project** on one of the local gallery's JSON files. This is a new private project. For a fresh AI variant, use the provided prompt instead. Model calls incur usage.
5. Review before publishing. Use an unlisted link for a playtest. Downloadable HTML is limited to eligible free public single-player Creative releases, with built-in assets and permission to redistribute. A downloaded copy cannot be revoked.

## Evidence

| Check | Result | Scope |
| --- | --- | --- |
| TypeScript and Vitest | 1,727 tests in 215 files | Three complete shards, no failed files |
| Local journeys | 30/30, plus a focused rerun of 9/9 | Includes both Worker bundles. See [test instructions](creator-quality.md). |
| Launch as guest | Chromium, WebKit and Firefox | Both links, gameplay, switching, opening and reloading. Widths 320, 768, 900 and 1366 CSS px. |
| Cold page at 390 px | 4,191,688 down to 572,900 transferred bytes | Chromium lab run. Excludes the document. First-view JS gzip estimate went from 282,360 to 104,091 bytes. |
| Studio entry at 390 px | Layout shift 0.1433 down to 0.0002 | Cold route sample, emulated screen. |
| Northlight Keeper | 18.66 ms GPU p95 and 4.7 ms CPU p95 | 368 samples on a laptop RTX 3060 at 960 × 540. One scene and one device. |
| Private OpenAI evaluations | 38/58 passed after inspection | Across successive builds and repeated hard prompts. One additional account setup failed before metering. |
| Separate Studio sessions | 3/7 completed end to end | Includes a successful final create, edit, guest win at 175 points and link withdrawal. Test accounts removed. |
| Metering | USD 1.734223 estimated | 58 evaluation receipts and 12 separate Studio receipts. A request can use multiple model calls. |
| Offline collection | 12 imports, 42 independent test runs across 10 games | Two built-in projects, nine unmodified generated games and one visual remix. Two imports saved privately and launched on staging. |

The report and reproducible fixtures are local. Open `local-report/quality/showcase/index.html` or extract `local-report/quality/Jotcade.zip`. Run `node scripts/quality-package-check.mjs` after the browser and import checks. Use `node scripts/quality-touch.mjs` for the separate mobile-size offline runs. Keep API credentials, browser sessions and raw logs outside the package.

### Package verification

All twelve titles reached a win in the offline Chromium player. The two starter routes used emulated touches at 390 × 844 with networking disabled. Pearlbound finished at 1,763 points and Northlight Keeper at 1,656 points. A second file-opening smoke test in WebKit and Firefox started both the 2D crafting game and the 3D orbital remix. Use `node scripts/quality-browser-pack.mjs` to rerun it. It checks initial ticks and visible draw commands in those engines.

The final local ZIP contains 52 files and 15,460,391 bytes. Its SHA-256 digest is `105a3f690f5900978702f6d68b02c2d7e43b7a72753ec84fa0a6812bd56bd352`. Rebuilding the package can change the checksum, even if the games are identical.

## What still needs work

- Check visual identity and motion beyond a single frame. An orbital sample passed logical checks with extra ship models. Its original failed result remains in the ledger. The curated **Orbital Courier** changes the draw script and player-facing metadata only. To reproduce the distinction, compare R17 with the exported JSON and inspect `scripts/quality-orbit.mjs`.
- Add repeated trials on unseen briefs, with independent checks before publishing a reliability target. R16 passed 5 of 6. Tide Clock missed the exact defeat tick on that attempt. A separate R17 generation passed the boundary on ticks 89 and 90. Retries cost money. Avoid silently treating a retry as a first-pass success.
- Test on physical mid-range phones, including battery, low-memory recovery, context loss and keyboard overlays. Browser emulation and laptop timings are insufficient to forecast device-wide frame rates.
- Validate creator outcomes with opt-in playtests. Compare time to first successful play, deliberate abandonment, repeat edits, unlisted sharing and return play. Instrument counts without storing prompts, chat transcripts, access tokens or individual replay streams in analytics.
