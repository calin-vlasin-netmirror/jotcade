# Test a playthrough

For a new game in Studio, open **Prompt builder → Test a playthrough**. Pick **2D** or **3D**. The option is available from Auto and the 2D and 3D modes. Saved games use **Test game** in Preview. FPS and MOBA use their own control schemes.

1. Describe the game. For example, two switches must be held together for half a second to collect water. Space waters a seed and E switches on a lamp. Watering and switching on the lamp in that order wins. With only one switch held, the player earns no points.
2. Choose Left and Right together. Set the duration to 0.5 seconds and select **Add move**.
3. Select Space, add the move, then select E and add that move. Choose **Win** as the expected result.
4. Add **Check 2**. Try Left alone for 15 ticks, then Space and E. Choose **Exact score** and enter **0**.
5. Choose **Use in Creative**. The prompt now includes both checks as editable lines. Review the message before building. Opening the builder and changing checks uses no AI requests.

Each check starts at the beginning of the game. Multiple keys selected for a single move play simultaneously. Wait releases all keys. One tick is 1/30 second. Use whole ticks or seconds that correspond to an exact number of ticks. The game inserts a release between two consecutive single taps of the same action key.

To change a move, click its numbered button, change the keys or duration and save. Cancel leaves the previous move intact. The bin removes the selected check. Reopening the builder reads valid checks back from Chat, including hand-edited outcomes.

Each game can have two checks in the same dimension. Each check supports 16 moves, 600 ticks including releases and 200 characters of commands. The expected result is Win, Lose, Still playing or an exact score from 0 to 999999999. One sequence can check both a status and a score. A passing check verifies that example and does not establish that every route or visual detail is correct.

## Local verification

Run `node node_modules/vitest/vitest.mjs run src/playthroughBrief.test.ts src/studioJourney.test.ts` and `node scripts/playthrough-builder-local.mjs`. Use `PLAYWRIGHT_BROWSERS_PATH=0` with project-local Chromium. The browser script rejects external requests and API writes, exercises the dialog at desktop and phone sizes, and saves local screenshots in `local-report/playthrough`.
