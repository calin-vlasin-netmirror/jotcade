# My Games

**Resume** opens the most recently updated active project. **Preview** opens the private draft in Studio. **View game** and **Copy link** always use the current release. A project with a newer private revision also shows the version available to players. The **New draft** filter finds these projects. This separation follows the distinct creation and publishing flows described in [Roblox Creator Hub](https://create.roblox.com/docs/production/publishing/publish-games-and-places).

Search combines terms from titles and visible formats in any order, ignoring case and accents. Searching for `padurea 3d` finds a 3D project named *Pădurea de Gheață*. Prompt text, tokens and release links stay out of the index. Format categories reflect the saved engine. A generic Creative 3D program cannot be classified reliably as an FPS from its title alone.

The browser keeps the whole project list searchable and mounts artwork near the viewport using [Intersection Observer](https://developer.mozilla.org/en-US/docs/Web/API/Intersection_Observer_API). This applies [windowing](https://web.dev/articles/virtualize-long-lists-react-window) only to expensive covers. Controls remain in the keyboard and accessibility trees. The management API still returns the entire collection.

In Trash, choose **Expiring soon** to prioritize recovery, then **Restore** to confirm. Restoration creates a private draft. Publishing again is a separate action. A stale action refreshes management tokens and requires a new selection.

## Local checks

- `node node_modules/vitest/vitest.mjs run src/projectBrowse.test.ts` tests search, sorting, draft status and engine classification.
- `node scripts/project-browser-local.mjs` opens a 50-project fixture in Chromium at 320, 390, 768, 1024 and 1440 CSS pixels. It exercises list-load retry, filtered bulk selection, conflict recovery, delete cancellation and rendered preview covers. Screenshots go to `.tmp/library50`.
- `node scripts/manage-games.mjs` uses an existing local Worker bundle and staging-mode assets with Miniflare. This covers the full management lifecycle and unlisted guest access. Omit `--staging` for local-only verification.
