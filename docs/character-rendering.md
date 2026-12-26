# Character rendering and materials

## Try it

In Frostveil or a generated arena, pick a hero and choose **Inspect 3D**. Drag to rotate, switch between **Close-up** and **Full body**, use **Run** and **Idle**, then **Try attack**. In **Graphics settings** choose High or Ultra to see the detailed models in a match. For adventure, maze and Creative games change **Graphics quality** in the pause menu. Art direction remains stylized fantasy or science fiction.

## Models and animation

- The original ten Frostveil heroes use 25 bones at close range. Detailed generated heroes can use 23 to 27 depending on their mantle and dragon anatomy. Articulated details include hands, eyelids, jaw, mantle trim and dragon tails. Compact characters retain the original 18-bone hierarchy. Geometry is shared per outfit while skeletal poses stay independent.
- The adventure, maze, Creative 3D and scripted 3D players share seven original costumes on 19-bone rigs. Motion comes from local gameplay state. A bounded pool supports up to eight detailed actors per scene. More distant actors and large crowds use the existing lower-cost representations. The arena has its own separate 5v5 renderer.
- Explicitly assigned artwork and custom models take priority. Prompt parts with named limbs can receive elbow and knee deformation when they form an upright limb. Imported models with existing clips, topology or authored rig data retain their animation path. Meshes without named limbs do not acquire an invented skeleton.
- The fortress, towers, village and near trees use additional modeled detail. Keep old Blender drafts for rollback. Export the current field again before editing the new vertices in Blender.

## Surface library

Each layer stores normal XY, pigment and cavity detail, and roughness variation. The eight tileable finishes are steel, scale mail, brocade, leather, wood, granite, skin and crystal. Palette-only models use a finish inferred from the original color. Imported texture atlases use their own material path.

The first frame uses a 64 px preview. Baking proceeds in short idle slices with a timer fallback. Full layer size is 256 px on coarse pointers, 512 px on lower-thread desktops and 1024 px on desktops reporting at least eight logical threads. The largest array is 32 MiB before GPU mipmaps, shared across materials per renderer. After the last owner leaves, pending work is cancelled and texture resources are released. These are runtime procedural textures, not scanned assets. They do not add texture downloads or new provider calls.

## Verification

- `npm run test:graphics` runs unit tests and browser scenarios for avatars, worlds, quality tiers, authored models, combat, shader output and resource disposal.
- `npm run test:graphics:gpu` uses a physical GPU in installed Chrome. The arena test runs a local snapshot stream at 20 Hz. Browser frame timing and online network latency are distinct metrics.
- `node scripts/character-detail.mjs --hardware` waits for the detailed array, exercises poses and writes comparison frames to `.tmp/characters47/after`. The optional `--baseline` run uses an earlier tree saved under `.tmp/graphics47-before/src`.
- `node scripts/staging-graphics.mjs` opens the public staging demo, checks the model viewer and starts solo matches on desktop and an emulated touch viewport.
