# Art direction for Creative 2D and 3D games

Open a saved Creative game in Studio and select **Preview**. Stop the running preview and leave fullscreen to see **Art direction**. Use it for colors, materials, backgrounds and eligible 3D cameras. For new objects and interactions, open **Project files → Visual layout** below the preview.

## Start with a visual brief

Describe the subject, where the player should look, and what must stay playable. Two examples for Studio chat follow.

> Build a 2D diving game in a sunlit reef. Keep the middle of the screen clear. Give the diver a yellow suit and use pink coral at the edges. Make three white pearls sparkle. Tap a pearl to swim to it, then return to the boat. Show air at the top left.

> Give my 3D delivery game a moonlit harbor. Use dark water, a wooden jetty and a red lighthouse. Frame the whole crossing with a fixed camera. Keep the arrow controls, pickup positions, timer and win condition unchanged.

For a color or framing change, the **Art direction** controls use no AI credits.

## Lighting across a project

For programmable Creative 2D and 3D games, the Graphics Director recognizes settings in English and Romanian. A recognized new game brief gives the generator a compact set of colors for the scenery, the subject, rewards and hazards. The actual renderer stores one lighting choice with the project. New revisions keep it during unrelated edits. Use a multi-stage script or the existing environment tools when stages need different weather or scenery.

Try **Schimbă doar iluminarea** in Studio to preview a different mood, or **Set the lighting to #b480ff** for a specific key light. Supported single lighting commands can run locally without a new generation. More complex edits still use the normal generator. For requests explicitly scoped to graphics, such as **Schimbă doar grafica într-un stil neon**, the Creative program editor preserves the simulation files, modules, controls and private notes and validates the proposed draw file against them. Unsupported combinations may need separate edits.

Under **Art direction → Lighting**, choose Electric dusk, Polar night, Copper sunset, Blue lagoon, Lantern woods or Solar eclipse. You can enter **Stil neon, lumină violetă, umbre #18326d, contur #aaffee** and select **Try**. Change Shade, Light and Rim with the color controls. Pair a backdrop if you want to replace the current background. **Compare** restores the original frame temporarily. **Use original lighting** removes the lighting treatment. **Preview changes** opens the normal private preview. Test movement before saving.

* 2D applies a gradient to the background behind the characters and HUD. An opaque playfield drawn over the background can hide this effect. 3D adjusts the existing directional and hemisphere lights, plus the illustrated panorama or plain sky where supported. Spatial scenery and imported backgrounds retain their own sky.
* Score increases produce a soft half-second response in play. Reduced-motion mode disables this accent. The preview always uses a still frame.
* On eligible fixed 3D cameras use **Low angle**, **Diorama** or **Overhead** to fit the opening frame from a new elevation. Dynamic cameras and games with pointer-dependent aiming keep their authored projection.
* **Art Studio → Visual brief & collections** offers **Match project** for new image and model prompts. A saved brief takes precedence. Inspect or clear this field before generating. New asset requests follow the usual usage rules. Selecting a lighting style alone makes no asset requests.

Lighting travels in a bounded, inert comment at the end of the draw file. This keeps the first-line palette, the simulation signature and existing replay inputs intact. Browser review receives a validated theme identifier and optional RGB values. The 3D software projection remains approximate. FPS scenes, Arena, Runner and classic templates retain their own art pipelines.

Run `node scripts/graphics-direction.mjs` with the local Playwright Chromium browser to compare actual frame pixels on phone-sized 2D and desktop WebGL views. The script also measures 2D Canvas command submission. This timing excludes GPU completion and network time.

## Try a look before saving

1. Choose a **Backdrop**. The same six themes provide an illustrated 2D background or a 3D panorama.

   | Theme | Good for |
   | --- | --- |
   | Aurora | Snow, mountain lakes and northern lights |
   | Grove | Forests, gardens and fireflies |
   | Reef | Coral, shafts of light and bubbles |
   | Dunes | Sandstone canyons and desert sunsets |
   | Orbit | Ringed planets and space travel |
   | Skyline | Neon rooftops and city lights |

2. Choose a swatch in **Object colors**. A swatch can affect several objects of the same kind and color. Where available, **Find in scene** marks the matching parts in pink. Select **Show colors** to return. Give objects distinct six-digit hex colors such as `#FFC451` and `#46CDB5` if you need to recolor them independently.
3. For a supported 3D block, choose a **Material**. Try **Wood** for decking, **Stone** or **Moss** for ruins, **Sand** for paths, **Metal** for machinery, **Glass** for windows or **Neon** for markers. **Water**, **Ice** and **Lava** give surfaces distinctive finishes. **Plain** returns to a regular block. Add slippery movement, swimming or damage separately in the game rules.
4. Use **Compare** and **Show edits** to check the opening frame. **Reset** clears all pending art edits. Select **Preview changes**, play the proposed version, then choose **Apply changes** to save a new draft version. Publishing is a separate step.

## Frame a 3D scene

Open **Camera** inside **Art direction**. **Orbit** rotates around the existing target by up to 180° in either direction. **Elevation** tilts the view within the range shown for that camera. **Zoom** ranges from 25% to 200%. At 200% the camera is half as far from its target, with the same field of view. **Reset camera** keeps other art edits.

**Fit opening** frames the starting objects at the selected angle. It ignores the sky and screen text. Play through movement near the edges to check that nothing essential disappears. The fit action can be unavailable with custom artwork, Studio scenery, streamed terrain or objects outside the supported range.

The sliders need one fixed, top-level `camera` call in `scripts/draw.js` with literal numbers. Use an initial distance of 0.1–1,500 world units from the target and a field of view of 10°–135°. Edit a moving chase camera in the script. Games that read pointer coordinates can depend on the original projection. Northlight Keeper locks its view so that tapping a crystal still steers to it.

## Label a moving object in 3D

Use `worldLabel(text,x,y,z,size,color)` in the draw script. The first three coordinates locate the anchor in the scene. Increase Y to lift a name above a model. Size is expressed in pixels on the virtual 960 × 540 display, so a distant name stays legible. Keep scores and instructions in `text()` at fixed screen coordinates.

```js
camera(0, 6, 11, 0, 1, 0, 58)
for (let k = 0; k < 3; k++) {
  let x = (k - 1) * 4
  surface('metal', x, 0, 0, 2.4, 0.4, 2.2, '#5476b0')
  worldLabel(k === 0 ? 'Pickup' : k === 1 ? 'Charge' : 'Deliver', x, 1.7, 0, 20, '#e2f5ff')
}
text('Carry the battery to the last dock', 480, 36, 24, '#ffffff')
```

For a moving object, pass the same position variables to its model and label. Anchors behind the camera or outside its visible range disappear. Labels can show through walls. If the location is secret, only draw its label when the player discovers it.

Use short captions. The player displays up to 24 characters including an ellipsis, fits each caption within a third of the display width, and keeps positive font sizes between 12 and 42 pixels. It considers the nearest 32 visible anchors first. A label can shift a few rows to avoid other labels and HUD text or disappear for a crowded frame. Markers are visual only and do not add a tap target.

## Place an object and give it a purpose

In **Visual layout**, choose an object from the **New prop** list, then tap the grid or choose **Add**. Drag or use the arrow keys to move the selected object. In 3D the grid looks down on X and Z. Set Y for height. Use **Snap** to line up a row of crates.

For a short collection challenge, place two `key` props and one `door`. Set the keys to **Collect for points** and the door to **Win after all pickups**. Pickups count once per run. The door checks pickups on this layer only. Existing win and loss rules remain active.

- Under **All interactions**, check the player coordinates. The turquoise cross shows the starting position. A 3D contact uses X and Z and ignores height. In 2D you can instead select **Tap or click the object** for the layer.
- For a moving obstacle, set **Motion** to patrol, set **Travel each way** and **Cycle (s)**, then scrub **Motion preview**. Keep the red hazard ring clear of the starting position.
- Choose **Preview layout**, then **Propose layout**. Play the proposal before saving. In 2D these props draw over the original art. In 3D a wall or camera angle can hide a prop. A layout change can start a new progress save.

| Visual layout setting | 2D | 3D |
| --- | --- | --- |
| Position | X 0–960, Y 0–540 | X −16 to 16, Y −10 to 30, Z −9 to 9 |
| Size | 8–320 pixels | 0.1–12 world units |
| Trigger radius | 4–320 pixels | 0.1–12 world units |
| Travel each way | 1–480 pixels | 0.1–16 world units |

The placement layer supports up to 32 props and uses one module slot. Patrol cycles last 0.5–30 seconds. Each pickup can award 0–10,000 whole points. The editor uses degrees from −180° to 180°. Scripts use radians for object rotation.

## Work directly in the draw file

Open **Project files → Source**, choose `scripts/draw.js` and select **Edit source**. These short drawing examples assume a matching Creative project. Keep the existing gameplay code and replace any earlier background or camera call when adapting them.

### A 2D courier

The screen is 960 × 540 with the origin in the upper left. Sprite positions refer to their centers.

```js
backdrop('reef')
sprite('coral', 80, 462, 132, '#EF7284')
sprite('diver', 300, 246, 96, '#FFC451')
sprite('key', 670, 238, 58, '#FCE695', 0.45)
text('Find the brass key', 480, 38, 26, '#FFFFFF', 'center')
```

### A 3D harbor

The first three camera numbers place the camera. The next three set its target. The optional final number is the field of view in degrees, defaulting to 55°. Blocks take center coordinates followed by width, height and depth.

```js
backdrop('aurora')
camera(4, 6, 12, 0, 1, 0, 48)
surface('water', 0, -0.45, 0, 22, 0.3, 14, '#176584')
surface('wood', 0, -0.15, 0, 8, 0.3, 2, '#AD774D')
model('lighthouse', -3, 1.5, 0, 3, '#CA414D', 3.14)
model('boat', 2.6, 0.35, 2.4, 2, '#F7C24A', 0.7)
```

## When an edit seems to have no effect

- **Missing sky** — A custom background, Studio sky or streamed world can take priority. Use one `backdrop` call per frame. A later `clear`, `gradient` or `sky` can replace it. An opaque full-screen rectangle can cover it.
- **Missing swatch** — Modular projects sample up to 96 color groups from the opening frame. Later objects can share a sampled color. Check text colors, transparency and late-only objects in the draw code.
- **Busy screen** — Keep counters apart and leave a separate line for instructions. Check the smallest phone preview. The player can separate some overlapping edge labels. It preserves the main playfield and small button positions.
- **Validation warning** — The frame budget is 600 drawing commands. Art direction edits must fit the 8,000-character draw file. If you edit the generated `placed_props` module or its hooks by hand, restore their original source before reopening the placement editor.

See [2D backdrops](creative-backdrops.md), [3D panoramas](creative-panoramas.md), [fixed cameras](creative-camera.md) and [prop names and placement](creative-expedition.md) for more examples.
