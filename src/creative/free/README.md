# Creative 2D and 3D components

Open **Skyforge Station** to combine resource gathering, crafting and defense with one or two players. The [creator guide](../../../docs/creative-systems.md) explains the entity API and includes a small game you can build from four scripts.

Open **Lantern Strike** in Creative 3D. Line up the turquoise ball with Left and Right, then press A (Space or F). On a touchscreen tap the lantern you want to hit. Clear all three bridges before running out of throws. Time your last shots around a moving gate. [The editable project](physicsDemo.ts) uses a ray for the aim guide, rotating rigid bodies for the ball and towers, and a moving collider for the gate. The game awards points for displaced or tipped lanterns. Being on target by itself earns nothing.

Open **Tide Runner** in Creative Studio under Auto or 2D. Hold Right or touch the road to drive. Use A or tap to boost. Deliver three beacons in 38 seconds. The truck goes over hills on suspension and switches to water propulsion in the bay. Drive through the inlet and return to the coast. Solar cells you took on the trip out stay collected. Inspect [the six ordinary script files](tide.ts) for the vehicle, scene transitions, animated skyline, music and language variants.

Open **Pulse Relay** in Creative Studio under Auto or 2D. Drive with Up, steer with Left and Right, reverse with Down and hold A to clear nearby barriers. On a touch screen hold the road to steer and blast. A second driver can cross the line for the team when the host supplies paired controls. The example uses [six editable files](relay.ts). The same APIs are available to the AI generator and the source editor.

## Use a helper in multiple files

Open **Project files → Reusable modules**. Start with Motion, Progression or HUD, or type a different name and write your own named function declarations. Adding a module makes its helpers available to the project. Call them from the relevant core script to make them run.

Three editable asset pack templates also appear here. **Soundtrack** creates `audio_pack`. Call `scoreTide(0.6, i.pressA)` in update for a driving score and a short sparkle. **Textures** creates `texture_pack`. Call `tileHarbor(80,400,6,'#375474')` in draw to paint a pier. **Animation** creates `animation_pack`. Call `signalFlare(480,270,stageTime()%2)` in draw to animate a marker. Each template generates its assets from code.

For example, add a module named `rewards` with this function.

```js
function collect(points) {
  s.points += points
  emitEvent('bonus', points)
  score(s.points)
  sound('spark')
}
```

Initialize `s.points=0` in init.js. Call `collect(50)` from update.js when the player picks up an item. A later module can read `eventValue('bonus')` in the same update or in draw.js. Save an event's timestamp on `s` for a longer animation. Removing the last call to a function allows its file to be removed. The editor checks the entire project before proposing an edit.

To make a targeted change from chat, try “In Pulse Relay, edit only garage.js so the cars accelerate faster. Keep the stages, controls, graphics and score rules.” The structured patch response includes an array of changed modules. An empty array retains all existing modules. An entry with an existing ID and an empty source array removes that module. A replacement supplies the complete module body. Check the proposed files before applying the revision.

## Place visual props

In a private Creative Free 2D or 3D project, expand **Project files → Visual layout** below Reusable modules. Pick an object and tap the grid, or select **Add** for a centered object. Move the numbered markers by dragging or by focusing the grid and using the arrow keys. Clear **Snap** for precise movement. The selector can reach overlapping props. Enter coordinates directly to reach the exact edge. Use **Undo placement** or **Redo placement** for up to 40 changes while the editor is open.

- 2D uses the 960 × 540 display. A grid step is 30 pixels. The background shows the opening frame from your original program. Placed sprites draw over the original frame.
- 3D uses a top-down grid centered at world origin, X from −16 to 16 and Z from −9 to 9. Grid steps are one world unit. Y is the height of the model center. Adjust size and yaw, then check the game camera in the preview. A placement can be outside the initial view or obscured behind another model.

**Preview layout** validates the scripts and renders a still image with built-in art. The generated file is available to inspect below it. **Propose layout** submits the change through Studio's existing review flow. Run the playable preview before saving. No module is added by opening the tool or previewing a layout. Closing the editor discards unsubmitted changes.

### Animate an object and add interaction

In **Orbit Patrol**, add a gem near the bottom of the grid where the ship can reach it. Set **Motion** to **Patrol left and right**. Set **Travel each way** to 90 and **Cycle (s)** to 4. Scrub **Motion preview** to see the path. The grid displays the position at that time. **Preview layout** always renders the opening frame.

Set **Interaction** to **Collect for points**. Choose the radius of the dashed ring and the bonus. **Duplicate prop** makes a copy with the same rules at a nearby spot. Add a star, place it along the ship's route and choose **Win after all pickups**. This goal checks every pickup placed in this layer. **Win the round** gives an immediate victory and **Lose the round** makes a hazard. Existing victory and defeat conditions still run. A scripted ending on the same tick takes precedence. Avoid placing a hazard or finish on the starting position.

Use **All interactions** to review the player coordinates. The turquoise cross locates the opening position. The selector lists numbers present at startup in game state, including one nested level. Choose screen coordinates for 2D, or world X and Z for 3D. Height is ignored for contact. Choose **Fixed at zero** for a stationary axis, such as Z on Sunset Rally. In 2D the whole layer can instead use **Tap or click the object**. The original project also receives the tap. Select **Score panel** to move or hide the counter. Preview and propose. Test your draft in Studio before applying it.

The layer draws up to 32 props and shares the game's draw budget. It generates `placed_props.js` and a final `paintPlacedProps()` call in draw.js. Interactions add init and update calls, store collected objects and bonus points in the current run, and emit `layout_pickup`, `layout_hazard`, `layout_finish` or `layout_gate` with the object's one-based number. Access the event with `eventValue` in draw. Pickups add a separate bonus after the original score calculation. A restart clears the bonus. Early returns in the main update must move into helpers before enabling interactions.

Changing a module may invalidate older saves. The editor refuses to replace edited helpers, conflicting names or modified calls. Keep the manual changes, or restore the generated helper and calls to continue using the editor. To remove an untouched layer, delete all its props and preview the proposed removal.

### Hand a layout to another creator

Open **Share or import a layout** and choose **Copy layout**. Send the text to a collaborator using the same game format. The text contains placement data, motion, interaction rules and HUD settings. Prompts, project scripts and player field names stay out of the handoff. Paste the text into **Layout text** and choose **Load into editor**. Check the local coordinates, then preview the replacement. Undo restores the previous working layer. Saving and publishing are separate actions. This is an asynchronous handoff. Collaborators do not edit the same project simultaneously.

## Shared state and scenes

- The core files run as init, update at 30 Hz, and draw. Each helper uses its caller's permissions and operation budget. A draw helper cannot modify stored objects or emit gameplay events.
- Module names use lowercase ASCII letters, digits and underscores, beginning with a letter. Up to 24 characters are allowed. Declare helpers with unique names using `function name(args) { ... }`. Helpers may call other helpers. Recursion and browser imports are unavailable.
- `stage()` returns the current stage, initially 1. Change it with `stage(n)` for integers up to 256. `stageTime()` measures seconds since the last change. Use a helper to create the next layout, place actors or clear prior objectives. A stage number alone has no visual effect.
- `emitEvent(key, value)` sets a number, boolean, null or short string under a key for this tick. The last value for a key wins. `eventValue(key)` returns the value or null. Use up to 32 names per tick. Keys accept 1–40 ASCII letters, numbers, underscores or hyphens. Strings allow 160 characters.
- `i.paired` tells the game whether two sets of controls are available. `i.partner` has the same buttons, press edges, pointer and tap fields as the main controls. Give the game a solo path. The host is responsible for transporting or replaying a second input stream.
- Game snapshots preserve state, stage timing, current event values and partner button edges. A change to a module starts a new save compatibility group. Editing draw.js alone retains compatibility.

### Persistent rules, economies and shared worlds

Try this prompt in Creative 2D or Creative 3D.

> Make a co-op foundry. Sol trades two crystals for a permit. Save faction trust, ore and relay buildings as worldData records. Trade with worldRule and restock every six seconds with scheduleEvent. Light three relays before air runs out. Support taps and keys.

**Tide Foundry** is an editable example. Tap Mine twice, Trade, then Build. Repeat three times. Space, E and Q do the same. To add trust to an existing project, choose **Project files → Reusable modules → Guild standing → Review hooks**. The example tracks score gains and sets `s.guildLedger.pass` when Sol trusts the player. Use that field to unlock your own dialogue, building or shop.

Put named records on `s` so the normal save and replay machinery includes them. The following calls in init.js create an inventory and an NPC.

```js
s.book={}
s.events={}
s.bag=worldData(s.book,'inventory','crew',{ore:0,credits:0})
s.sol=worldData(s.book,'npc','sol',{trust:0,stock:0})
scheduleEvent(s.events,'delivery',180,180)
```

In update.js a periodic delivery clears surplus stock. One trade changes four fields together.

```js
if(takeEvent(s.events,'delivery'))s.sol.stock=0
if(i.pressB){
  const price=marketQuote(2,s.sol.stock,2,0)
  const traded=worldRule([[s.bag,'ore','>=',2]],[
    [s.bag,'ore','-',2],[s.bag,'credits','+',price],
    [s.sol,'stock','+',1],[s.sol,'trust','+',1]
  ])
  if(traded)sound('coin')
}
```

- A book holds up to 128 records, each with 1–24 initialized fields. Kinds, IDs and fields use 1–32 ASCII letters, digits, hyphens and underscores. Avoid built-in property names. Values can be booleans, numbers within ±1 billion or strings up to 160 characters. Reopening the same kind and ID requires the same field names and types. The original values survive. Read a record in draw.js with `worldValue(s.book,'npc','sol','trust',0)`. The fallback applies when the record does not exist.
- `worldRule(guards, changes)` requires every guard to match and returns a boolean. Each list holds up to 24 rows, with at least one change. Compare using `== != > >= < <=`. Change fields using `= + - *`. Writes to the same field apply in order. The VM checks all rows before committing any write. Add your own affordability checks for each cost.
- `marketQuote(base,stock,demand,reputation)` returns a positive integer. Supply pressure ranges from half to triple the base. Reputation from −100 to +100 changes the price by up to 20%.
- A queue holds up to 64 events. Use positive integer delays in ticks at 30 Hz. Omit the repeat delay for a one-shot. Scheduling an existing name returns false. `eventIn(queue,id)` returns remaining ticks or −1 for an absent event. `cancelEvent(queue,id)` removes it. `takeEvent(queue,id)` consumes one due event, skipping any missed repeats. Only simulated time counts. The regular VM state size, operation and replay budgets also apply.

On published creator games, solo players resume a paused game with **Continue game**. To host a separate two-player checkpoint, sign in and choose **Play together → Shared world** on a release that uses these mechanics. Share the private invite link. The server checkpoints both seats every five seconds and on pause or disconnect. Return through **Shared world** with the host account. A partner reuses the link with the same account or guest browser. Both seats must be present to resume. Keep the release published and unchanged.

Hosts can have one shared world per release, up to ten active worlds. The original seven-day window stays fixed across reconnects. The normal 30-minute active round limit still applies. Rematch starts a fresh round. Ordinary Duo sessions still expire after two hours. Opening a preview in Studio does not create a shared world.

### Revisitable scenes and saved sectors

In init and on transitions, use `enterScene('port', 1)` to open a scene revision. Valid names have 1–40 ASCII letters, digits, hyphens or underscores. Revision numbers start at 1 and end at 65,535. `sceneState()` returns the same data record each time you revisit that exact scene and revision. `sceneId()`, `sceneRevision()` and `sceneTime()` expose its name, revision and time since entry. Re-entering the already active revision keeps its timer. Stages and scenes are independent, so a later stage can revisit a changed scene.

```js
// init.js
enterScene('port', 1)
s.x = 0

// update.js
if (i.right) s.x += 4
const sector = chunkState(floor(s.x / 128), 0, 1)
if (i.pressA && !sector.opened) {
  sector.opened = true
  score(score() + 1)
}
if (s.x > 900) win()

// draw.js
clear('#132b49')
for (let col = 0; col < 8; col++) {
  const saved = peekChunk(col, 0, 1)
  if (!saved || !saved.opened) sprite('gem', col * 128 + 40, 235, 32, '#ffa746')
}
sprite('hero', s.x, 270, 40, '#76f2cc')
```

In update or init, `chunkState(column,row,revision)` creates or reopens an individual sector record. Coordinates are whole numbers in ±1,000,000. In draw, `peekChunk` reads one without allocation and returns null for an untouched sector. Changing a scene or sector revision opens separate data. Returning to its earlier revision recalls its earlier values. Use up to 32 scene revisions and 256 modified sector records across a run. Regenerate untouched scenery from seeds. This directory is part of the game snapshot and deterministic replay. It follows the active save through pause and resume. A restart clears the directory. There is no cross-release migration or shared global database.

### Streaming 3D terrain

In draw, set a camera and call `streamWorld(631,23,'alpine')` once. Keep the same seed (integer 0–2147483647), amplitude (0–60) and biome (`alpine`, `desert` or `islands`) while travelling. In any phase use `worldHeight(631,23,'alpine',x,z)` for ground elevation at x,z within ±1,000,000. On islands, sea level is zero and the ground can be underwater. Use the result for altitude, terrain following or floor constraints. The scenery has no implicit physics bodies. Add collision shapes explicitly for interactive objects.

**Sky Courier** shows this in an editable project. The game sends the three terrain parameters and integer cell locations to a fixed same-origin endpoint. Each cell covers 64×64 units. Height data uses 33×33 signed 16-bit values at 1/128 unit precision with shared borders. The renderer streams 25 cells on desktop and 9 on compact screens, displays nearby terrain in more detail, and reuses meshes and a bounded cache. The centre immediately appears from the same seed. If a batch is unavailable, the client computes it locally. Posters, game saves and replays require no tile requests. Preserve changes to an area separately with `chunkState`.

## Physical movement

`body(x,y,w,h,vx,vy)` creates a rectangle with a top-left position, positive dimensions, optional velocities in units per second, and fields for contact, steering, health and solidity. A body starts with one hit point. Instantiate reusable objects in init or update.

```js
// init.js
s.car = body(44, 240, 44, 24)
s.car.yaw = PI / 2
s.walls = [body(315, 200, 12, 150)]

// update.js
drive(s.car, i.up - i.down, i.right - i.left, 350, 260, 1.2)
if (moveBody(s.car, s.walls, 0, 0)) s.car.speed = 0
score(floor(s.car.x))
if (s.car.x >= 850) win()

// draw.js
clear('#152135')
for (let wall of s.walls) if (wall.solid) rect(wall.x,wall.y,wall.w,wall.h,'#ff8466')
sprite('car',s.car.x+22,s.car.y+12,54,'#57fdeb',s.car.yaw)
tutorial('Up to drive. Steer around the barrier.',4)
```

- `moveBody(actor, obstacles, gravity, bounce)` sweeps the horizontal and vertical axes against up to 128 static boxes, then sets `hitX`, `hitY` and `grounded`. Positive gravity points down. Bounce ranges from 0 to 1. Start actors outside walls. Use `touching(a,b)` to detect overlapping rectangles.
- `drive(actor, throttle, steer, acceleration, maxSpeed, drag)` updates velocity and yaw. Throttle and steering range from −1 to 1. Zero yaw points up. Call `moveBody` to integrate the position.
- `damageBody(actor, amount)` reduces HP, returns true on destruction and disables solidity at zero HP. Remove or hide broken scenery in your drawing code.
- Use the same movement functions on the X/Z ground plane of a 3D game by mapping the second coordinate to Z. `overlap3D(x,y,z,w,h,d,x2,y2,z2,w2,h2,d2)` checks two axis-aligned boxes specified by center and full size. Rotating meshes do not change those colliders. The system omits articulated bodies, impulses between dynamic objects and a general 3D rigid-body solver.

## Large worlds and NPCs

- `nearbyChunks(cameraX,cameraZ,size,radius)` returns a moving square of origins with fields `x,z,col,row`. The size must be at least 1. Radius 0–4 provides 1–81 tiles. Generate only the visible neighborhood and save durable changes separately. This API calculates a local window over a procedural world. It does not load remote terrain or persist off-screen actors automatically.
- `terrainHeight(x,z,seed,scale,amplitude)` gives smoothly interpolated seeded terrain using world coordinates. `heightAt(grid,x,z)` samples a rectangular numeric height map of up to 64 × 64 cells with bilinear interpolation and clamped edges. Use the same sampler for render and gameplay height.
- `nextCell(rows,x,y,goalX,goalY)` returns `{x,y,found}` for the next four-directional step. Use up to 32 × 32 cells of equal-length strings, with # blocked. For crowds compute `s.field=navField(rows,goalX,goalY)` once, then call `followField(s.field,x,y)` per actor. Rebuild when walls or the goal change. A blocked or unreachable destination returns `found=false`.

## Feedback and limits

In draw use `meter(x,y,width,current,maxValue,color)` and `tutorial(text,seconds)` for a HUD and stage hints. `burst(x,y,age,color,radius,count)` and `burst3D(x,y,z,age,color,radius,count)` animate for one second. Pass an age in seconds since an event. Each particle uses one draw command, capped at 24 per burst. Available `sound(name)` cues are power, coin, alarm, win, shot, glass, jump, hit, heal, spark, step and engine.

### Rigid bodies and vehicles

Create a centered `rigidBody(x,y,width,height,mass)` in init or update. Use a positive mass for dynamic boxes or zero for static geometry. Positions are in world units, velocities in units per second and angles and spin in radians and radians per second. The simulation uses positive Y down. Set `vx`, `vy`, `angle`, `spin`, `friction` (0–2) and `bounce` (0–1) directly. For a 3D game use these on a plane, such as X/Z with zero gravity or X/−Y for a side view.

Call `stepBodies(bodies,gravity,waterY,current,buoyancy)` once per update. Only the first two parameters are required. Pass at most 24 distinct bodies, including static obstacles. The solver uses two substeps, separating axes for rotated box contacts, linear and angular impulses, friction and penetration correction. The return value counts contacts across both substeps. Each body's `contacts` counts its own. Fast objects can cross a thin wall between samples. Use swept `moveBody` for fast top-left boxes against static geometry. The rigid solver approximates each contact with a single point. It does not solve joints or arbitrary 3D shapes.

When water is enabled the body reports `wet` from 0 to 1 using its submerged vertical extent. Current moves it horizontally. Drag damps motion and spin. Buoyancy defaults to 1.65 times gravity at full submersion. Adjust it from 0 to 10 for the whole group. The water surface is horizontal and the game draws any visible waves.

For vehicles call `suspension(car,leftGroundY,rightGroundY,throttle,travel)` before stepping the group. Supply ground heights at the two wheels, about 38% of body width left and right of center. Spring compression and relative wheel velocity apply lift and torque. The return value counts loaded wheels. Throttle ranges from −1 to 1. Travel is the spring extension below the chassis. Start with a 90 × 26 chassis, gravity 840 and travel 28.

### Three-dimensional rigid bodies

Start with a prompt such as “Build a 3D tabletop bowling game. Use sphereBody3D for the ball, boxBody3D for five towers and a kinematic barrier. Show a raycast guide and award points when the towers fall. Give me four shots.” Inspect the generated scripts in Studio and test the preview.

The following small example uses the Creative Free interpreter. Put each section in its corresponding script. The scene starts with the ball resting on the platform. Aim with the arrow keys and use A to launch it into the target. The camera looks toward negative Z.

```js
// init.js
s.ball = sphereBody3D(0, .5, 3, .5, 2)
s.target = boxBody3D(0, .8, -3, .9, 1.6, .9, 1)
s.floor = boxBody3D(0, -.25, 0, 9, .5, 12, 0)
s.all = [s.ball, s.target, s.floor]
s.launched = false

// update.js
if (!s.launched) {
  s.ball.x = clamp(s.ball.x + .1 * (i.right - i.left), -3, 3)
  if (i.pressA) {
    impulse3D(s.ball, 0, 0, -32)
    s.launched = true
    s.start = time
  }
}
stepBodies3D(s.all, -14)
if (s.target.z < -3.6) {
  score(100)
  win()
} else if (s.launched && time - s.start > 3) lose()

// draw.js
sky('#2d4278', '#fcbb99')
camera(0, 4, 10, 0, .5, 0, 46)
drawBody3D(s.floor, '#344876')
drawBody3D(s.ball, '#56ffdd')
drawBody3D(s.target, '#ff8a4c')
```

#### Shapes, motion and forces

- `sphereBody3D(x,y,z,radius,mass)` and `boxBody3D(x,y,z,width,height,depth,mass)` produce plain, saveable records centered on the shape. Lengths are in world units. Radius and each box dimension accept 0.025–500 units. Positive mass up to 10,000 is dynamic, with a minimum effective mass of 0.01. Mass zero is fixed. For a moving platform use mass zero, set `kinematic=true` and assign velocities. Its motion can push other bodies.
- Read and write `x,y,z`, linear velocities `vx,vy,vz` per second, and world angular velocities `wx,wy,wz` in radians per second. `yaw,pitch,roll` are radians in the renderer's YXZ order. Body speeds are capped at 300 units and 80 radians per second. `friction` accepts 0–2 and mixes as the geometric mean of the two surfaces. `bounce` accepts 0–1 and the lower value wins. Set both objects for a lively bounce. Normal approach speeds below 0.35 settle without bouncing. `drag` and `angularDrag` accept 0–30.
- `impulse3D(body, ix, iy, iz)` applies a linear impulse and wakes a dynamic body. Append a world-space point `px, py, pz` for the corresponding angular impulse. The inverse inertia follows the rotated shape. `localPoint3D(body,dx,dy,dz)` returns world coordinates for a local offset. Use it for an attached marker or a force application point.
- Call `stepBodies3D(bodies,gravity)` once per update. Gravity is signed along Y, with positive Y up. A 30 Hz game tick advances four 1/120-second substeps. Append an array of `distanceLink3D(indexA,indexB,length,stiffness)` records to constrain center-to-center distances. Indices are zero-based. Stiffness accepts 0.01–1 and defaults to 1. At least one endpoint must be dynamic.
- For water call `stepBodies3D(bodies,-9.81,links,waterY,currentX,currentZ)`. Pass `[]` when there are no links. The last two arguments default to zero. `wet` indicates submerged fraction. Sphere volume uses the submerged cap, while boxes approximate submersion from their projected vertical extent. Water damps linear and angular motion. A body with `buoyancy=2` settles about halfway below the surface. Water visuals are separate.

#### Contact, aiming and rendering

- `stepBodies3D` returns the number of distinct touching pairs this tick. A body's `contacts` is a count of distinct partners. `touches3D(b,index)` checks a particular partner using that tick's array order. These include sensors. Setting `sensor=true` detects overlap without rebound or support. Pairs with two mass-zero bodies are skipped.
- `grounded` detects a supporting solid in the current step. `impact` is the largest closing speed at a solid contact. Supported groups at rest sleep together after 24 quiet ticks. A velocity, impulse or moving collider wakes them. Read `sleeping` for status.
- `contact3D(a,b)` reports the current geometric overlap independently of contacts during the last update. It returns `hit`, `depth`, a point `x,y,z` and normal `nx,ny,nz` from A toward B. `raycast3D(bodies,ox,oy,oz,dx,dy,dz,maxDistance)` returns the closest hit, its index, distance, position and outward normal. The direction is normalized. An optional trailing index skips one body. A miss has `index=-1`. A ray starting inside reports distance zero. Rays and geometric queries leave the bodies untouched.
- `drawBody3D(body,color)` draws one box or sphere at its simulated transform. Mesh artwork, terrain and props do not create colliders automatically. Approximate them with explicit shapes where contact matters.

#### Solver scope

The solver handles up to 24 distinct bodies and 16 links per call under the normal VM work budget. Keep densely overlapping groups small. Narrow-phase costs include face clipping and the number of active contact points. A full 24-body overlap can exceed the tick budget. The solver checks oriented boxes against 15 separation axes, clips face contacts to at most four points, and performs six sequential impulse passes. It applies tangential friction and separate penetration correction. Fast spheres sweep against fixed spheres and boxes, including rounded corner tests. This stops them at the first impact within a substep. Moving pairs, sensors and boxes use discrete contact tests. Thin, fast-moving objects can still pass through one another. The implementation targets games with simple shapes and moderate stacks. Mesh collisions, arbitrary joints, fluid surfaces, gyroscopic precession and exact long-term energy conservation are outside its scope.

### Cinematic timing and music

Use `timeline(sceneTime(), [[0,12],[2,6],[4,9]])` for one camera coordinate or animated value. The function accepts up to 64 time/value pairs with increasing times, interpolates smoothly and holds each endpoint outside the range. Call `cinematic(sceneTime(), 2, 'The inlet', 0.3)` last in draw for animated letterboxing and a caption. Inputs and simulation continue during a caption. Write any input gate explicitly.

Call `music('drive',0.65)` from init or update. Choose calm, drive, battle or off. Intensity ranges from 0 to 1 and brings in percussion and extra melody notes. The standard solo player follows the simulation clock after an input gesture. The track shares mute, pause and the 12-voice limit with sound effects. Gameplay never depends on the device's sound support.

The project supports three core files plus 32 modules, 128 module declarations and 120,000 source characters inside a 136,000-byte project. Each AI replacement can contain up to 512 lines per changed file. The interpreter caps initialization at 100,000 work units, update at 40,000 and draw at 65,000. A frame can submit 600 draw commands. Saved state holds up to 8,000 entries with at most 1,024 elements per array and 96,000 serialized characters. A session can last up to 30 minutes. Replay from scratch also has a cumulative simulation budget of 30 million units, so sustained expensive ticks reduce the supported replay length. Start large projects with one playable scene, reuse helpers, page terrain on demand and edit individual modules.

## Player language and achievements

In the standard Creative 2D and 3D player choose **EN**, **RO**, **ES**, **FR** or **DE** under the controls. The player remembers the choice in this browser. It translates controls, pause and result labels, badge descriptions and tips. Game authors can supply alternatives in a text label, objective, cinematic caption or tutorial. For example, use `tutorial('Go[[ro]]Start[[es]]Vamos[[fr]]Partez[[de]]Los', 4)`. Keep each tutorial translation within 68 characters. The first segment is the fallback. Existing custom text without an alternative stays as written. The locale changes display commands, leaving simulation and replay unchanged.

Expand **Achievements** to see the three milestones. Increasing the score during play earns **On the board**. Winning earns **First clear**, and winning within 60 seconds of simulated game time also earns **Quick finish**. A resumed game includes all earlier ticks. A starting score or a stale frame cannot grant badges. Some games do not offer points or cannot be finished in one minute.

Guest and preview achievements are cosmetic records for this browser and game logic. Changing the title, format, simulation or helper modules creates a different guest record. Signed-in players on published creator games store achievements per account and release. The standard player reads and merges those records, isolates each account's local cache and retries pending local bits on the next visit. Guest badges never upload into a signed-in profile. These client-reported milestones have no authority over leaderboard scores or payments.

## Reproducible local checks

```sh
npx vitest run src/creative/free/ server/creative.test.ts
node src/creative/free/modules-performance.mjs
node src/creative/free/modules-browser.mjs
node src/creative/free/tide-browser.mjs
node src/creative/free/tideFoundry-browser.mjs
node src/creative/free/layout-browser.mjs
node src/creative/free/physics-performance.mjs
node src/creative/free/physics-browser.mjs
node src/creative/free/rewards-browser.mjs
```

The performance test checks 600 frames and requires identical snapshots after replay. One local sample produced the following results. Timings cover the simulation and command construction. Browser rendering, display hardware and network latency are outside these figures.

| Scenario | 95th percentile | Peak update units | Peak commands |
| --- | ---: | ---: | ---: |
| Pulse Relay | 0.715 ms | 157 | 430 |
| 128 agents, 32 × 32 navigation field and 81 terrain tiles | 0.726 ms | 7,018 | 235 |
| Tide Runner | 1.234 ms | 763 | 480 |
| 24 rigid boxes in water and 256 saved sectors | 0.422 ms | 22,875 | 25 |

The separate 3D benchmark below checks a complete six-throw win in Lantern Strike and two 600-tick stress runs. It compares the final snapshot to a fresh replay and to a replay resumed from a saved midpoint. The timings come from one local run, with a 33.3 ms frame budget at 30 Hz. They exclude GPU work, network time and hosting overhead.

| 3D scenario | 95th percentile update | 95th percentile update + commands | Peak update units | Peak commands |
| --- | ---: | ---: | ---: | ---: |
| Lantern Strike, 288 ticks | 0.626 ms | 1.957 ms | 7,650 | 379 |
| 24 mixed bodies with raycasts | 0.708 ms | 0.792 ms | 16,700 | 25 |
| 24 bodies and 16 distance links over water | 0.327 ms | 0.406 ms | 5,454 | 25 |

The WebGL check plays through all three bridges on Chromium at widths of 960 and 375 pixels. Its shot sequence also exercises gate collisions and retries.

Chromium checks exercise touch-size and desktop viewports, paired progression, adaptive music after a user gesture, the layout editor with 2D and WebGL previews, language selection and an isolated account fixture. The fixture intercepts its own requests and never uses a real player's profile.
