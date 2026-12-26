# Jotcade on phones and tablets

The [current brand guide](brand.md) and [browser checks](TESTING.md#interface-regression-checks) cover the redesign shipped in v0.1.30. The images linked below document the original concepts.

[Implementation plan](IMPLEMENTATION-PLAN.md) · [Homepage](design/Jotcade-Homepage-Responsive.png) · [Studio](design/Jotcade-Studio-Responsive.png) · [Super Admin](design/Jotcade-Super-Admin-Responsive.png)

**Release requirement** · A creator can sign in, create, edit, test and publish a game entirely on a phone or tablet. A guest can play a shared game with touch alone. The owner can administer Jotcade from either device. The screens below are English design concepts. [Local milestone 1 tests](qa/MILESTONE-1.md) cover the homepage and guest player. Real-device testing and the remaining milestones are pending.

## Layout rules

Use one responsive web app. Choose layouts by the space available to each component, including tablet split view and short landscape windows. These widths in CSS pixels are starting points. Switch earlier when longer content or larger text needs more room.

| Available width | Homepage and library | Studio | Super Admin |
| --- | --- | --- | --- |
| Under 600 | Compact menu, demo next to the introduction, two game covers per row or one if needed | One panel at a time with Chat and Preview tabs | Navigation drawer and stacked inputs |
| 600–959 | Pair the prompt and scene if both fit. Use two or three covers per row. | Tabs with a full-width preview | Drawer, paired fields when labels fit |
| 960 and above | Wide hero, three or four covers per row | Chat and Assets on the left, Preview on the right if both fit | Two-column forms. Restore the sidebar when space permits. |

Use a minimum 44 × 44 CSS pixel touch area for controls and at least 56 × 56 for primary game controls. Respect safe areas, allow browser zoom and use legible form text of at least 16 CSS pixels. Provide visible focus, accessible button names and keyboard alternatives. Essential actions must work without hovering, gestures or a physical keyboard.

## Homepage and sign-in

![Phone and portrait tablet homepage concepts](design/Jotcade-Homepage-Responsive.png)

- Keep the prompt and **Create game** near the top. On narrow screens, move the illustration beneath the prompt. Wrap actions if needed. Preserve the fox and keep **Play demo** clear of the main character.
- Keep the caret and submit action reachable above the software keyboard. Long prompts wrap inside the field. Closing the keyboard, rotating or signing in must preserve the draft.
- The menu includes all desktop links. Closing it returns focus to its trigger. Game names and validation messages wrap without widening the page.

## Studio and games

![Phone Preview tab and tablet landscape split editor](design/Jotcade-Studio-Responsive.png)

- Keep **Publish** accessible in the header and **History** in the project menu on small screens. Keep the current draft, unsent text, version, scroll positions and job ID outside the individual panes.
- When both panes fit, reserve at least 300 CSS pixels for editing and 600 for Preview, plus the divider and gutters. In split view or with large text, return to tabs. Keep the last active pane selected. Reconnect to an existing job after a network interruption.
- When an edit finishes, announce it and offer **Preview** without interrupting typing. Closing Preview pauses the game. Returning lets the user resume or restart.
- Fit the game to the available width and height. Preserve its aspect ratio, playfield, score and hit targets. Remap touch coordinates after resizing. In short landscape windows, collapse secondary controls and place touch controls in reserved space beside the playfield. Allow inline play in both orientations, including when fullscreen is unavailable.
- On touch devices offer left and right controls under the left thumb and **Jump** under the right. Support moving and jumping together and tapping again for double jump. Clear held inputs on interruption. Pause on rotation or backgrounding and resume from the same score and position. Limit scroll suppression to active game controls. Keep the rest of the page scrollable.
- Apply these controls to the demo, Studio preview and published player. Keep a keyboard option for tablets with a keyboard attached.

## Sharing and guest play

![Creator chooses visibility, shares the game link and a friend opens the play page](design/Jotcade-Publish-and-Play.png)

- Follow the [publishing and guest access rules](PUBLISH-AND-PLAY.md). Let creators review visibility, title, cover and creator name before publishing. Provide **Copy link** alongside the phone's share menu. Keep the full URL selectable when clipboard access is unavailable.
- Open the game page directly. Keep **Play now** visible ahead of recommendations and long descriptions. One tap starts the game inline. Allow **Play again**, **Share score** and **Report** without login.
- On desktop, center a wide player with keyboard controls. Use the same URL on tablets and phones. In a small in-app browser keep the inline player usable and offer the link for use in another browser.

## Player reviews

![Guest result, sign-in with draft and review list on a phone](design/Jotcade-Game-Reviews.png)

Keep **Rate this game** below **Play again** and **Share score** on public games. Open a full-width form on a phone and a compact panel below the game on wider screens. Provide five labeled star choices with 44 × 44 CSS pixel touch areas, keyboard selection and a text equivalent such as “4 out of 5”. Show the remaining character count and keep the action reachable with the software keyboard open. Keep selection and text across rotation and sign-in. [Review rules](GAME-REVIEWS.md)

## Super Admin

![Phone and tablet AI and Usage settings](design/Jotcade-Super-Admin-Responsive.png)

Keep the environment visible while editing. Use decimal input for budgets, integer input for allowances and inline validation. Keep **Save changes** and **Discard** reachable above the bottom safe area without covering inputs or errors. In short windows let the action row scroll with the form. Show long user, report and audit rows as labeled summaries with expandable details. Keep all permissions, confirmations and MFA checks identical across layouts.

## Release checks

Use portrait viewports of 320 × 568, 390 × 844, 430 × 932, 768 × 1024 and 820 × 1180, then repeat in landscape. Include a tablet window resized across both layout thresholds and a 1440 × 900 desktop regression check. Record OS, browser, viewport and result for each run. Verify touch and the software keyboard on actual iPhone and iPad Safari and Android phone and tablet Chrome before the pilot.

| Scenario | Pass condition |
| --- | --- |
| Type a long prompt, rotate, sign in and return | Prompt survives. No horizontal page scroll, obscured submit button or unsolicited request. |
| Resize or change tabs during generation, then reconnect | One job, one resulting draft and at most one allowance consumed. Unsent follow-up text survives. |
| Hold right and double jump, rotate and exit fullscreen | Controls release, gameplay pauses and the player can resume without losing progress. No accidental page movement. |
| Publish on a slow connection and share to a signed-out device | Repeated taps create one release. The recipient can play, pause and restart without an account. |
| Rate with touch, rotate, sign in, then edit with a keyboard | Stars and comment survive the transition. Posting once creates one review. Replay stays available after cancellation. |
| Open a message link from a different network in a phone browser and a tablet's in-app browser | The recipient reaches the correct game. Neither a login prompt nor an install prompt blocks play. Copying the URL also works without the native sharing menu. |
| Complete MFA, change a budget, rotate and pause generation | No lost values, duplicate actions or accidental saves. Pause works independently of the form. |
| Enlarge text to 200%, use keyboard navigation and reduced motion | Content reflows. Every action remains reachable. Focus stays visible. Optional animation respects the preference. |
