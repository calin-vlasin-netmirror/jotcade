# Designing models in Jotcade Creative

Choose **Creative** in a new Studio chat and import [Resonance Forge](examples/resonance-forge.json). It includes a tuning fork with an illuminated core and a portable energy cell. Pick up the amber cell on the left, approach the tuning fork, press **E** or **Use**, and walk through the north gate. Activating the fork changes the light inside its model.

Try this follow-up in **Build**.

> Redesign the tuning fork as a weathered brass astrolabe. Add a sapphire globe inside two angular supports. Keep the glowing core linked to the power switch. Preserve the map, collision boxes, objectives and script logic.

## Bringing in your own character

Open **Art Studio** and select the 3D slot that matches the role in the scene. Expand **Import GLB / glTF or a sprite** and choose a self-contained glTF 2.0 file. Use a model you created or have permission to use. During import the browser reads the embedded geometry, skin and animation channels. Only validated triangles, numeric rig data and a small raw pixel atlas are uploaded. No external URI is fetched.

| Resource | Supported input |
| --- | --- |
| Geometry | Up to 4 MB, 40 primitives and 6,000 triangles. The converted asset must fit within 850,000 bytes. Use uncompressed geometry and a single embedded buffer. |
| Materials | Base color, metallic, roughness and emissive factors. Up to four textured materials share a 128 × 128 atlas for base color, metallic/roughness and tangent-space normals. Use embedded PNG or JPEG images up to 2048 × 2048, with UV0. |
| Skin | One skinned mesh with up to 80 joints, four normalized influences per vertex, and up to 160 scene nodes. |
| Clips | Up to six skeletal or rigid clips, 192 channels each and 300 keys per channel, with 60,000 values total. Use linear or step interpolation for translation, rotation, scale and weights. |
| Expressions | Up to eight position morphs on one mesh. Target names are read from `extras.targetNames`. |

**Play clip** previews the imported motion. Choose an animation and an expression, adjust its strength or the material sliders, then choose **Save a copy**. The selected clip loops in play. Saving an expression fixes that channel to the chosen weight across the copy’s clips. The original stays in the library. Choose **Preview changes** and apply the revision to update the game.

### Match clips to gameplay

Use **Animation** for the default loop. Expand **Gameplay animations** on an imported character, choose a clip for each supported action, then **Save a copy**. An assigned action starts at the first key when it becomes active. A short action such as firing can end before the end of a long clip. Keep attacks short and use in-place locomotion so the visual model stays near its collision shape. **Preview rate** and scrubbing affect only the editor.

| Character | Actions |
| --- | --- |
| Adventure hero | Idle, run, jump, attack and interact. Pickups and quest changes trigger interaction. |
| Adventure enemy | Idle and run |
| Maze or Creative FPS guard | Idle, run and attack |
| Creative FPS NPC | Idle, run and interact. A focused NPC uses the interaction clip. |

Object slots and Free Creative 3D scripts use the default loop. A crowd shares a limited set of animated meshes to control memory use. Very large groups can share a pose. A rigid prop can follow an animated parent, and a separate rigid attachment can follow a bone. Use nonzero rest scales and include every required parent in the exported scene.

### Animate a line of dialogue

Import a rig with a mouth or jaw morph and at least one free clip slot. Pick that shape under **Expression** and open **Animate speech**.

- Choose **Try speech timing** to test the sample line, or type a short line. The editor approximates mouth opening from vowels and pauses.
- For timing matched to your recording, choose **Local speech sample**. Use a mono or stereo 16-bit PCM WAV, 8–96 kHz, up to 12 seconds and 4 MB. The editor measures the local sound level 20 times per second. Speech with little background noise works best.
- Drag the clip slider to check the pose, then adjust **Strength**. **Save a copy** adds a separate, silent facial clip to the new asset and selects it for playback. Body motion remains in the previous clips.

Only the animation curve is included in the copy. The waveform and typed line stay in the browser. This is an approximation with one expression channel. It cannot distinguish phonemes, reproduce the speaker’s voice or animate a face that lacks morph targets.

Rigid models without clips can use the procedural groups body, head, leftArm, rightArm, leftLeg and rightLeg. The browser renders the metal and roughness response in WebGL. The software fallback uses plain colors. Keep the triangle count low for scenes with many independently animated characters.

## Setting up an FPS scene

In **Scene editor**, choose **3D view**. Tap an object, or choose its ID in the inspector. Use **Frame selection** to bring it close. Drag a translation arrow to move, a scale handle to resize, or a rotation ring to turn it. Players and actors can change facing. Boxes and doors turn in quarter turns to stay aligned with collision bounds. The editor shows walls at cutaway height. Use **Playtest** to inspect the full first-person view.

The orbit view and map share the object list, grid, placement tools and undo history. For example, place a Switch gate in the 3D view and switch to Map to check the path. You can apply changes to the draft after testing.

Under **Scene appearance**, choose a preset to adjust the lighting, weather and accent. The 3D editor previews a directional shadow map and up to four light objects. Toggle **Preview shadows** for a clearer view of small details. This toggle is local to the editor. Playtest uses the game's own lighting and contact shadows.

In Studio, select an object and open **Ask AI about this selection** in the inspector. Choose **Refine model** or **Accent light** to draft an instruction, or type your own. **Use in chat** adds the scene, object ID and coordinates to your message. It leaves the message unsent for review. Apply pending scene changes first so the chat can use the saved layout.

## Adjust performance while playing

Pause a 3D adventure, maze or Free 3D game to change **Adaptive resolution** below the game. In Creative FPS, find the same checkbox in **Game settings**. It starts enabled and is shared across 3D players in this browser. Turning it off restores the normal device resolution cap on the next rendered frame. **Reset settings** in Creative FPS turns it back on.

After about a second of slow frames the renderer lowers the pixel count one step. It waits for at least four seconds of smooth frames before increasing detail, and waits longer after an unsuccessful increase. Free 3D can also switch shadows off at the lowest resolution and restore them first. The setting leaves movement, collision, controls, saves and replay timing unchanged. Posters and 2D games keep their original resolution.

## Editing a model by hand

Open **Project files → Source → scripts/art.jot**. Each line starting with `// @model` adds one rigid part to the visual model for an existing entity. You can also add these lines to a script that already contains gameplay rules. The first part replaces the default visual. Delete all parts for one object to restore its built-in model.

```
 // @model cell cylinder 1 0 1 15 3 15 #334466
 // @model cell cylinder 3 3 3 13 13 13 tint glow
 // @model cell cylinder 1 13 1 15 16 15 #334466
```

| Field | Meaning |
| --- | --- |
| `cell` | Entity ID in a scene file |
| `box`, `ball`, `cylinder`, `cone` | Shape bounded by the next six coordinates |
| `x0 y0 z0` | Lower corner in local units |
| `x1 y1 z1` | Upper corner. Each value must exceed its lower counterpart |
| `#RRGGBB` or `tint` | Fixed color or live entity color, including changes made by a `color` action |
| `glow` | Optional luminous material |

Use integers from 0 through 16. Y points up and positive Z faces forward. The renderer scales the cube to the object's width, height and depth. Its collision shape, interaction range and script events still come from the scene file. Luminous surfaces use the existing shader. Use a light entity to illuminate the surroundings.

Each model supports up to 24 parts and 16 paint choices. A project can include 320 parts in total. A model uses one geometry with a maximum of 48 triangles per part. Studio validates target IDs, colors, bounds and budgets before loading. Models travel in the same source, version and publication as the rest of the game. They use the normal generation request without a separate image or asset API.
