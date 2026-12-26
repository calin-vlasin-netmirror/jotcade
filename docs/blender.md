# 3D Studio exports

Open **Tools → 3D Studio**, expand **Blender & GLB** in the scene panel and select a visible model or the entire scene. A selection includes its children and moves the root to the origin. Hidden branches are omitted. Game rules, private prompts, account credentials and gameplay scripts stay out of exports. The native scene data includes Marketplace license references. Licensed content can be edited for use in games. Standalone resale is prohibited.

## Static download

**Download static GLB** exports the current Three.js scene through GLTFExporter in the browser. It captures geometry, hierarchy and materials in the rest pose. It works without installing Blender or configuring a processing server.

## Editable Blender kit

**Download Blender kit** creates a ZIP in the browser without uploading the job. Extract it to a fresh folder. It contains the bounded scene description `job.json`, the fixed converter `build_scene.py` and instructions. Use Blender 4.2 LTS. Open the script in Blender's Scripting workspace and run it, or use this command in the extracted folder.

```sh
blender --background --factory-startup --disable-autoexec --python-exit-code 1 --python build_scene.py
```

This opens a separate background session and creates **Jotcade.blend** and **Jotcade.glb** next to the script. Move previous outputs out of the folder before running another export. Open the .blend file for a framed camera and editable lighting. Press F12 to render. The native file adds procedural bump detail for stone, wood, grass, metal and ice. The mobile preset uses fewer radial segments and disables edge bevels.

The converter reconstructs meshes from the editor's scene description. Some effects and geometry differ from the static browser version. Fire and snow use geometric stand-ins. Terrain keeps its 9 × 9 heightfield. Hero nodes become armoured pilots with ten-bone rigs, weighted rigid armour pieces and walk, patrol or wave motion when enabled. Other objects support spin, float, pulse and patrol tracks. A two-second timeline is exported. The converter does not bake game code, arbitrary physics or particle simulation into animation. Custom v1 models use their supplied shape descriptions. For import through Art Studio, prefer a single mobile model. The existing importer accepts one skeleton, up to 6,000 triangles and up to 40 parts. Large environments can exceed these game-asset limits.

## One file for the Frostveil battlefield

1. Open [Arena](https://staging.jotcade.com/studio?mode=creative&format=arena) and choose **Try Frostveil**, or reopen your existing private draft. In **3D Studio → Map → Blender & GLB** choose **Export .blend**. A cold start can take a minute. **Download Blender kit** also works offline. Extract the kit into an empty folder and follow its README to run `build_field.py` with Blender 4.2 in background mode.
2. In Blender 4.2 LTS use **Material Preview** or **Rendered** to see the embedded ground texture and material detail. The file captures the initial battlefield at Ultra detail, with the visible Studio layers, fortifications, foliage, river, scenery, lighting and a framing camera. Live units such as heroes and waves, weather animation, camera effects and combat stay in the engine. Shader effects such as moving water are approximated in a still scene.
3. Move towers, cores and lane bends in Object Mode. Duplicate, move or delete trees, rocks, shops and camps. Twenty game units equal one metre. Blender X points east and Y points north. Heights follow the terrain. Use **Object Properties → Viewport Display → Color** for tint. For structures and features, scale each axis between 0.1 and 4, rotate using XYZ Euler, and keep vertical offsets within 5 metres. Lane markers use horizontal movement only. Visual size does not alter combat range or collision rules.
4. In Edit Mode move Ground vertices along Z by up to 1.2 metres. Tower and core vertices can move on all three axes by up to 4.5 metres per axis. A map stores up to 1,400 changed ground vertices and 1,400 changed structure vertices. Preserve face topology, vertex order, custom properties, parenting and the Map identity collection. Avoid modifiers, constraints and applying transforms. Visible Studio layers accept transforms and tint. Use Studio for animation, hidden layers, object types, lights and additions. The environment batches, imported external meshes, changed texture files, node graphs and render settings stay in Blender.
5. Save a copy in Blender 4.2. Standard and compressed saves work. Return to the same draft and choose **Import .blend**. If the map has changed since export, reopen the source version or export again. Studio reads the local file as data without executing embedded code or sending the file to the server. Review the list, choose **Apply map edits** and use **Undo** if necessary. Verify the actual rendering through **Preview in game**. **Apply changes** saves the draft as a new version.

## Blender Cloud

In **Objects**, select **Download .blend from cloud** for a native layer export or **Build GLB on server** for a portable mesh with optional animation. Files stream back to the browser and are removed from temporary storage after conversion.

### Staging service

The site calls `jotcade-blender-staging` over its private `BLENDER` service binding. There is no public hostname for the conversion Worker. Deploy `wrangler.blender.jsonc` before deploying the site with that binding. Use the existing Jotcade-specific Cloudflare profile, account and Linux/amd64 Docker backend. The Dockerfile reads the two converter scripts, the job validator and the Node service and pins Blender 4.2.23 to its archive checksum. No Cloudflare credentials or Studio secrets go into the image.

The Worker routes to a single named Durable Object with one basic container. It starts lazily, blocks outbound Internet, authenticates the internal port with a per-room credential and rejects concurrent jobs. A readiness probe can repeat during startup, but a submitted export is never retried automatically. An idle timer and Durable Object alarm shut it down after work. Layer requests accept 28 KiB of JSON and run for up to 45 seconds. Layer results are bounded to 4 MiB for GLB and 16 MiB for native Blender files. The separate map route accepts 20 MiB of gzip data and up to 54 MiB of expanded scene data. The converter limits geometry and texture sizes, runs in background mode for up to 92 seconds and returns a compressed native file of up to 96 MiB expanded. The unprivileged Node service clears inherited credentials from the child environment and removes temporary directories.

The site requires a signed-in session, checks the request origin and validates the data before forwarding. The service validates the same schema again. A client can select `glb`, `blend` or `field` through `X-Blender-Format`. The browser never supplies URLs, Python scripts or file paths. A configured binding indicates availability of the route. A successful end-to-end conversion is the readiness check.

## Optional standalone GLB server

For a standalone CPU host, leave the private service binding unset. The following legacy connection enables the GLB button.

1. Install Node 20 or later and Blender 4.2 LTS on a private CPU worker. Ship `scripts/blender-worker.mjs`, `scripts/field-job.mjs`, `src/studio3d/blender/build_field.py` and `src/studio3d/blender/build_scene.py` in the same relative layout. Run as an unprivileged account isolated from project data and unrelated services, with constrained CPU, memory and temporary storage. Disable network egress for Blender.
2. Set `BLENDER_BIN` to the Blender executable. Use an independent random secret of at least 32 bytes, encoded as hex, for `BLENDER_TOKEN`. Supply these values through the process secret manager. The token is never passed to Blender.
3. Run `node scripts/blender-worker.mjs`. The server listens on loopback port 8576 or `PORT`. A TLS reverse proxy on the same host must forward only `POST /export` with the Authorization header. Set a 28 KiB request limit and allow 55 seconds for responses. Do not log tokens or job bodies.
4. On the Jotcade site Worker set `BLENDER_URL` to the HTTPS endpoint ending in `/export`. Store the matching `BLENDER_TOKEN` as a Worker secret. Leave both unset for local-only operation.

The bridge checks the creator session and request origin. It rejects arbitrary parameters and reconstructs a fixed service request, strips cookies and disallows redirects. The private service handles one process at a time with up to ten starts per minute, a 45-second subprocess timeout, no user scripts or input file paths, a per-job temporary directory and a 4 MiB binary output limit. The service returns only GLB files. The native .blend is built by the offline kit. Before scaling public access, provision per-creator compute quotas and a job queue.

## Verification

```sh
node node_modules/vitest/vitest.mjs run server/staging/blender.test.ts server/staging/blenderCloud.test.ts
node src/studio3d/blender/capture-browser.mjs
node scripts/blender-field-check.mjs
node scripts/blender-read-check.mjs
node scripts/blender-browser.mjs
node scripts/blender-check.mjs
```

The browser test uses Playwright Chromium without external requests. The integration check requires Blender on PATH or `BLENDER_BIN`. It creates a local .blend, renders a preview into `.tmp/blender-hero-preview.png`, imports its animated GLB with the Jotcade mesh reader, and verifies the authenticated service over loopback. It requires no Cloudflare, R2 or OpenAI credentials.
