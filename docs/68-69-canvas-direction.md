# Canvas editing and visual continuity

## 68 · Edit on canvas

Open a saved programmable Creative 2D or 3D project in Studio and choose **Edit on canvas**. The opening frame uses the same poster renderer, project art and lighting as the game. Tap a part or choose it by its coordinates. Drag a rectangle to include parts whose centers fall inside. On a keyboard, use the part list and edit controls.

- Select a part and try **Make it blue**, **Fă-l roșu**, a six-digit color or, on a block, **Fă-l din sticlă**. Custom colors apply after confirmation. Select linked parts explicitly to change a shared loop or palette across the project.
- **Move & resize** nudges fixed drawings by 12 pixels or 0.25 world units. Try **Mută-l la dreapta** or **Make it bigger**. Objects driven by gameplay or a shared draw call may need a chat edit.
- Drag across the ground and try **Pune 3 felinare aici** or **Add 5 trees**. Other supported props are rocks, flowers and mushrooms. A placement has 1–16 props. In 3D the camera projects the target to Y = 0. Above-horizon placements are rejected.
- **Set lighting to neon** and **Schimbă iluminarea în apus** affect the scene. Undo and redo retain up to 20 edits. Compare shows the original. Review in Studio opens a candidate for playtesting and explicit application. Closing the canvas discards local edits.
- For an idea outside the local vocabulary use **To chat**. This fills in an editable prompt containing the request, selected parts, colors and screen or world coordinates. No message is sent automatically. To avoid losing unsaved local edits, review and apply them before handing off another request.

## 69 · Reference palette

A **Reference image** under scene lighting, the Lighting panel or Art Studio accepts JPG, PNG and WebP files up to 8 MB. When project images are available on the canvas, select one from **Project art**. The browser samples colors locally and derives shade, key and rim swatches. Only colors and a matching direction enter the light settings or the editable visual brief. Save the brief in a collection to reuse it across generated artwork. Generating art follows normal Studio pricing.

The sampled frame palette and warnings flag very dark, bright or transparent opening frames, lighting with low contrast and edits that look unchanged at sample resolution. These are hints. Review custom art, mobile legibility and later scenes by playing the project.

## Scope and verification

2D hit testing uses shape geometry and sprite bounds. 3D uses nearest camera-ray intersections with oriented bounds. Art effects, text, transparent pixels, skinned parts and occlusion can make selection approximate. The part list can reach overlapping targets. The editor works on the opening frame and updates the draw script only. Collision shapes, triggers and navigation stay unchanged. A drawing rule reused later can change throughout play. Lighting is project-wide. Reference files stay local and their contents are never included in the chat handoff.

The local editor validates changes against project budgets and engine checks, then re-runs the opening frame. It rejects accidental linked edits outside the selection, unsafe color values and invisible or out-of-bounds placements. Dynamic and linked geometry can still be described in chat.

Run focused checks from the repository root. Set `PLAYWRIGHT_BROWSERS_PATH=0` if the project uses locally installed browsers.

```sh
node node_modules/vitest/vitest.mjs run src/creative/free/canvasDirector.test.ts src/graphics/reference.test.ts src/graphicsDirector.test.ts src/creative/free/look.test.ts --maxWorkers=2
node scripts/canvas-director.mjs
node scripts/graphics-direction.mjs
```

The browser harness tests phone, tablet and desktop viewports, including a real image decode, pointer selection, undo and redo, chat context, candidate contents, overflow and opening-scene selection timing. The test pages are local and block external requests.
