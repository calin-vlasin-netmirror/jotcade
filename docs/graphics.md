# 3D graphics in Jotcade

Frostveil and generated arenas share the field renderer. In the draft, open **Graphics settings**, select a preset and press **Done**. The saved preference is local to this device. New coarse-pointer clients and devices reporting at most four CPU threads start on Medium. Other arena clients start on High.

For supported 3D adventures, maze shooters and Creative 3D games, open the pause menu and find **Graphics quality**. Auto chooses Medium on compact displays or devices with at most four reported CPU threads, and High elsewhere. This setting is separate from Frostveil. Neither preference changes the published game, online simulation, saved map or replay.

## Rendering

- Low and Medium render directly. Pixel budgets, shadow resolution, surface detail and particle counts vary with the preset and renderer.
- High and Ultra use a shared WebGL2 half-float scene buffer, depth-aware contact shading, highlights at multiple scales and edge filtering. Ultra adds screen-space light bounce and temporal filtering where supported. Coarse pointers and reduced-motion preferences disable temporal sampling.
- Frostveil has biome-dependent surface relief, local lights and detailed hero materials. On Ultra, reflective river surfaces use a mask that excludes bridges and lava. Screen-space effects can only sample visible geometry. A WebGPU finishing pass is optional on supported arena clients.
- The game uses direct rendering when floating-point render targets are unavailable. Adaptive resolution and effect budgets protect slower devices. A preset describes the requested quality. Inspect `canvas.dataset.film` to see the active path. `Direct` means no shared post-processing. Arena `dataset.backend` distinguishes WebGL2 from WebGL2 with the optional WebGPU pass.
- Blender exports contain editable scene data. Camera-dependent shading, screen-space effects and dynamic light selection run inside the player.

## Checks

- `npm run test:graphics` checks the shaders and controllers, grazing surfaces, release of resources, quality switches, HUD, biome variation and WebGL fallback.
- `npm run test:graphics:gpu` requires hardware-accelerated Chrome. Its benchmark uses scripted snapshots in the online field renderer. Results measure graphics on one device, not network throughput. WebGL timer queries omit the optional WebGPU stage. Use displayed frame intervals to assess the whole pipeline.
- `npm run test:studio3d:roundtrip` checks compatibility with the Blender workflow.
- `node scripts/staging-graphics.mjs` starts two guest matches on staging. It checks Ultra on desktop and the default on an emulated phone. Screenshots go into `.tmp/staging-graphics`. This does not measure physical mobile hardware.

