# Handoff: work done in the second Claude session (through 2026-11-22)

Two Claude sessions worked on this project at the same time. This file lists what the second one built, so one session can carry on alone. Secrets are NOT in this repository (it is public): they live in Cloudflare environment variables and in the brain's scheduled-task instructions.

## Working rules that bit us
- Both sessions publish the Claude artifact (slug `fdfa22dc-8fa8-447f-b4ab-3138b3dcbd69`) and push to `main`. Before any page edit, `get_artifact` and re-pull the live `index.html`; before any push, `git fetch` and rebase.
- The artifact is shared publicly, so database writes from a chat are refused. Changes to the world go through the brain's instructions (scheduled task "Forest brain: Token + Gage (hourly)", `19 * * * *`, model claude-opus-5-5; never change the model unless the owner asks).
- The brain's instructions are capped at 65,536 bytes. Read the live text with `list_triggers` (save the output to a file; it is too large to read inline), edit, `update_trigger`, then check the stored prompt equals your file byte for byte.
- When adding a one-time "PENDING ..." block to the brain, fold the previous finished one into "WHAT THEY HAVE ALREADY BEEN GIVEN".
- Pushing `site/**` to `main` deploys to tokensforest.com in about a minute (`.github/workflows/deploy.yml`, repo secret `CLOUDFLARE_API_TOKEN`). Check with `gh run list --repo actrask/tokensforest`.

## Visitor notes (letters), built 2026-11-22
- `functions/api/letters/[[path]].js`: visitors sign in with Google (ID token checked at Google's tokeninfo endpoint against `GOOGLE_CLIENT_ID`), send a note to token, gage or both (600 chars, 3 a day, 5 waiting per person). Stored in `PHOTO_KV` as `letter:<id>`; public list `letters:public` shows first names only. Owner routes (approve, decline, delete, block, unblock) use `isOwner` from `notes.js`. `GET /api/letters/reply?id&who&text&k` sets a character's reply; `k` (or header `X-Forest-Sync`) must equal `NOTES_KEY`.
- `site/letters.js`: the "Notes from visitors" button and panel (loaded by `world-loader.js`). Owner devices also see "Approve notes (N waiting)".
- `site/keeper.html` (served at `/keeper`): the owner's approval page.
- Brain side: the "NOTES FROM THE WEBSITE" paragraph and a clause in step 1. Each tick it reads `/api/letters`, files new approved notes as `inbox/web-<id>-<who>`, and posts replies back with `NOTES_KEY` (the key is written in the brain's instructions).
- Needs from the owner before it works: Cloudflare Pages variables `GOOGLE_CLIENT_ID` and `NOTES_KEY` (secret; same value as in the brain's instructions), then a redeploy. Until then the panel says "Leaving a note opens soon."
- Not yet tested end to end: a real Google sign-in, and a real reply arriving from the brain.

## Pinhole pictures through the image generator
- `functions/api/develop/[key].js`: `GET/POST /api/develop/<who>-<id>.jpg` turns a pinhole frame into a sepia photograph with fal (`FAL_KEY`), cached in KV as `dev:<key>`, daily cap `DEVELOP_LIMIT` (default 12).
- Gage's map shows green dots where he took pictures; tapping one opens the picture.
- Not done: Token's paintings through the generator (needs a painting record format in the brain plus a text-to-image mode). A design was proposed to the owner, not approved yet.

## Page work in this stretch (all in the artifact and mirrored to `site/index.html`)
Floating rocks grounded; free view can look past the cliff (the spoiler stays hidden); "Gage is resting at his workshop" wording; haze reduced 15%; camera direction reworked for every shot; collapsible UI; Gage's duffel rebuilt; visitor summaries rewritten (brain rule "WHO HE REMEMBERS"); painting supplies for Token (brain block "PENDING PAINTS FOR TOKEN"); lens hatching with a fresnel falloff.
Not verified on screen: several new camera shots (bed close-up, over-shoulder, far, still, dolly).

## Nightly narration audio
- Each night at 00:25 Chicago a scheduled wake-up in the second session records the finished day's tellings with Kokoro (voice `bm_lewis`, speed 0.9), publishes the mp3+json to the artifact as `audio/<who>-<day>-<fnv hash of text>.*`, copies them into `site/audio`, and pushes. It re-arms itself each night.
- Recorder: `tools/narration/rec.py <days.json> <outdir>`; days.json is `[{who, day, text, sents}]` where `sents` are the beats' `s` values and `text` is them joined by spaces. Model files (`kokoro-v1.0.onnx`, `voices-v1.0.bin`) come from `https://huggingface.co/fastrtc/kokoro-onnx/resolve/main/`; set `TTS_DIR` to their folder; `pip install kokoro-onnx soundfile`.
- If a past day's telling is retold, its hash changes: record the new one and remove the old files for that who+day.

## Cam's own notes on the site and one-tap sync (third session, 2026-11-22)
- `functions/api/notes.js` + `functions/api/notes/sync.js`: Cam writes to Token or Gage from the pen button on tokensforest.com (owner devices only, `site/notes.js`). Notes wait in KV as `note:<id>`; the brain's paragraph "CAM'S NOTES FROM THE WEBSITE" files them as `creator_notes/<id>` each tick and posts the history back. Both directions use `NOTES_KEY` (header `X-Forest-Sync`).
- One-tap sync: in the artifact, Menu > "Sync to tokensforest.com" packs the world (plus creator notes) into a link to `/sync`, which posts it to `/api/world` (owner key). The site reads `/api/world` first; notes go to the private history, never to the public world.
- Camera: on the site (`site/photoreal.js`, `functions/api/photoreal.js`: Nano Banana Pro by default, Stylized/Realistic switch, Gage's look references in `site/sketches/gage_film_ref.jpg` and `gage_real_ref.jpg`) and in the artifact (frame travels in a link to `/develop`). Photos are kept in KV (`img:<id>`), listed by `/api/photos`. Daily photo limits are off unless `DAILY_LIMIT` / `IP_LIMIT` are set.
- Claude pages cannot fetch other sites, but a plain link carrying up to at least 600 KB after `#` reaches tokensforest.com intact (tested on Cam's iPad).
- Pending: `GOOGLE_CLIENT_ID` for visitor sign-in; Browser Cache TTL "Respect Existing Headers" (until then `index.html` must version `world-loader.js?v=N`).

## Presentation mode and day films (2026-11-22)
- `site/present.js` (loaded by world-loader.js on the public site; also published into the artifact as `present.js`) is the default view: a title card, then "Watch <name>'s day" plays the recorded narration over the 3D replays, with up to 5 realistic stills that slowly pan or zoom (Ken Burns: eased, alternating push-in / pan / pull-out, 1.4 s crossfades). "Dev view" (top-left) switches to the old full UI; the choice is remembered in localStorage `forestMode`. `#dev` / `#present` in the URL force a mode.
- Only days whose exact telling has a recording in `audio/` are offered. The device's own voice is gone from both copies of the page; an unrecorded day says it is still being recorded.
- The world module exposes `window.__forest` (play, stop, on, time, audio, sents, moment, days, fnv) for present.js.
- Stills: `tools/film/film.py` (frames → pick → develop), output `site/film/<who>-<day>-<n>.jpg` + `<who>-<day>.json` `{h, shots:[{n, src}]}`. The narration sentence must NOT be sent to /api/photoreal as `scene` (the model paints the words in). The endpoint needs the site's Origin header.
- Nightly scheduled task "Nightly day films (Token's Forest)" (trig_015PnQsD4KjH5sbnLp5H5sb2, 1:41 AM Chicago) follows `tools/film/NIGHTLY.md`. Costs about $1.50 per night (10 photos).

## The forest on a table: AR "table mode" (2026-12-04)
- `site/ar.js` (loaded by `world-loader.js`, public site only). It shows a button, "Put the forest on your table", only in a headset browser (user agent has `OculusBrowser` or `Quest`; `#ar` forces it for testing, `#arfix` holds the detail level). It opens a WebXR `immersive-ar` session and draws the whole map as a model on a real table.
- Two hooks in the page make it possible, and they must stay in BOTH copies of `index.html` (artifact and `site/`):
  1. the renderer line: `antialias:/OculusBrowser|Quest/.test(navigator.userAgent)` (edge smoothing on headsets only);
  2. two lines in `frame()` just before `// pass 1 color+depth, pass 2 normals, pass 3 pencil`: they set `window.__arKit` and call `window.__arDraw`. If a name in the kit is renamed in the page, update the kit line or the page stops drawing.
- How it draws: the world is not scaled; each eye's position is multiplied by S (world units per real meter) and the view stays rigid. No pencil pass in the headset (no ink lines, haze, sky, stars, bloom, particles). The picture is linear with the page's exposure, as on the page.
- Speed: the page is about 1.5 million triangles in 1,700 objects. When AR starts, still objects are fused into two merged meshes ("bake"), which takes a frame from about 3,000 draw calls to about 350. Characters, fires, water and anything that moves stay live. Detail steps down by itself if the frame rate stays under 30.
- The square shown is x -47..52, z -52..52 (cut at the cliff's lip; at the fence, x -36, until the cliff is known). The cave stays hidden until it is known. Trees are cut at y = 8 unless the treetops are switched on.
- The table's place is kept with a persistent anchor where the headset offers one; the size is kept in localStorage `forestAR`.
- Tested only in an emulator (IWER, Quest 2 profile, software rendering). NOT yet tested on a real headset: frame rate, the persistent anchor and page load time in the Quest browser are unknown.
- Not built yet: stepping into the map at life size, the sea and cliff face, hand tracking.
- 2026-12-05, after the first run on a real Quest 2 (it loaded; table mode was far too heavy and the page sluggish):
  - Hook 1 (headset antialias) is withdrawn: the renderer line is back to `antialias:false`. The only page hooks now are the two lines in `frame()`.
  - Headsets draw the page at pixel ratio 1 (the `DPR` line). `narrVoice()` guards a missing `speechSynthesis`: the Quest browser has none, and the unguarded call stopped the recorded narrator from starting there.
  - Table mode is lighter: no shadows, only the sun and sky lights, a plain coat on the wide ground, 0.75 eye resolution, the forest fused on the first headset frame, off-square geometry and clumped plants dropped.
  - The table no longer shows the whole map: it shows a square fitted around Token and Gage (9 units of margin, at least 26 across), fitted again when one walks out of it.
  - `ar.js` also adds a "Full screen" button in headset browsers (the Quest browser only hides its toolbar when the page asks).
  - Second pass the same day: the page's grade (exposure, warm pull-back, a soft shoulder) runs inside every material as the renderer's custom tone mapping; the wide ground is replaced in table mode by a light sheet built from `G()`; paths and pads (materials tagged `userData.proc`, whose base color is near white) are baked in an earth tan; clumped plants thinned to 60%; the help card shows the work per frame in ms.
  - Caching: the site serves .js with `max-age=14400` (4 hours) despite `_headers`, so a changed `ar.js` or `world-loader.js` only reaches a device when its `?v=` number is bumped, in `world-loader.js` and in the `world-loader.js?v=` tag of `site/index.html`. `ar.js` shows its build number (VER) on the table button and the help card.
  - Build 5: measured on the Quest 2 at 18 to 30 frames a second with 2.5 ms of drawing and 25 ms of page logic per frame. Profiling showed `quiltSolve()` (Token's blanket) takes about 55 ms on a desktop each time it runs, every 1.5 s even when Token is not in bed (every 0.3 s when he is). A third hook in `frame()` skips `quiltFrame`, `fabricSweep` and `nbFrame` while `window.__arDraw` is set. Worth fixing for every device: solve once and skip while nothing has changed. The kit also carries `WX_LEAVES` so table mode can hide the falling leaves. Tall trunks are now fused too (they had kept the page's bark texture), and the grade tames greens.
  - Build 5.1 (diagnostic): the help card shows the graphics chip's own time per frame (EXT_disjoint_timer_query_webgl2, where offered) beside the processor time, and a test switch on the right thumbstick click steps through: everything / no small plants / no plants and no fused forest / only the room (passthrough). On the Quest 2 build 5 measured 19 to 22 frames a second, and the processor-side split moved between "drawing" and "the page" from run to run, so it cannot be trusted to locate a graphics-chip bottleneck. Per eye in table mode: fused forest about 170,000 triangles, clumped plants about 100,000, Token and Gage about 87,000 (Gage's clogs 10,000 each), creek water 28,000.
  - Build 5.2: on the Quest 2 with only passthrough drawn (test step 4), table mode still ran at 27 to 30 frames a second, and removing half the geometry gained only 2: the page's own per-frame logic is the bottleneck, not the drawing. No GPU timer is offered on the Quest 2 browser. `frame()` now reads `arLean` (a headset is drawing) and skips `stageLights`, `deskLampFrame`, `haloLights`, the texture upgrade pass, `paintGlassEnv` and the 2D panels (theme, needs, minimap, status, clock; sound still updates). It also calls `window.__arMark(label)` between its sections; `ar.js` averages them and shows the three slowest on the help card. These lines in `frame()` must stay in both copies of `index.html`.
  - Build 5.3: in a headset browser (user agent with OculusBrowser or Quest, or `#headset` with `#ar`) the page never draws its full picture: `ar.js` shows a front screen (`#arLand`: hero drawing, the headset buttons, "Open the full page anyway") and sets `window.__arDraw` to an idle function, so `frame()` runs its logic (with `arLean` skips) once a second and returns before drawing. Leaving AR returns to it. "Open the full page anyway" restores the normal page; a "Headset screen" button goes back. The title card hides other buttons with !important rules, so these use inline !important visibility.
  - Build 5.4: the daylight preview (A or X) is gone; table mode always shows the real hour. The sun (or moon) casts shadows again in the headset with the engine's standard soft filter (`shadow.radius` 1.5 opts out of the page's PCSS), the shadow box fitted to the square, refreshed every 2 s. The two strongest point or spot lights on the square stay lit, without shadows. Atmosphere: a linear `scene.fog` in the page's `hazeCol`, across the table's depth. Ambient occlusion: when the forest is fused, a 192x192 height map is made of the square (ground plus every fused vertex), and each vertex's sky visibility is found from its horizon in eight directions, then stored as a `skyVis` attribute that multiplies only `reflectedLight.indirectDiffuse` (the sky's light, never the sun's). Checked at noon and at low sun. The stand-in ground sheet uses polygon offset, so pads and roots no longer flicker against it.
  - Found in the world data, not table mode (the page shows them too): feature `pole-pile` (Gage's three poles lashed at the top) is stored as kind `fallen_log`, so a 3.2-unit log is drawn against his wing stand; `camp-deadfall` is noted as "some forty paces north-east of camp" but stored beside it, also grazing the stand; and the duffel in the lean-to model sits about 0.08 units into the slope.
  - Build 5.5: 5.3 measured very smooth on the Quest 2 and 5.4 choppy, so 5.4's runtime shadow map and extra lights are gone. Sun and shadow are worked out per vertex of the fused forest and ground sheet instead (`sunAt`: a walk toward the sun over the height map, which is now filled from whole triangles; attribute `sunVis` scales all direct light, the sun being the only direct light drawn), and so is the light of every lamp or fire on the square (attribute `lampIrr`, added as Lambert direct light). This is redone every 20 s, spread over frames (`relightStep`). `frame()` runs `stageLights` once a second while a headset draws (`window.__arSlowTick`), so lamps have their brightness for the hour. A black see-through shell around the viewer, drawn in its own unclipped pass after the forest, dims the room as night falls (`A.dim`, 0.08 at noon to 0.70 at night). Left stick moves over the forest the way the viewer looks; right stick turns about the viewer's head and raises or lowers the map.

## Headset build 5.6 (ar.js only, plus version tags)
- The "white fish" by Token's door was a lantern's painted light pool on the ground (an additive glow decal). In table mode the baked lamp light replaces it, so the 6 pools are hidden while in the headset and restored on exit.
- The passthrough dimmer is much darker at night: 0.16 by day, up to 0.94 at full night.
- Atmosphere: aerial haze plus low ground mist in the scene's haze color. It is done by swapping in replacement fog shader chunks, which are restored on exit.
- Approach cards: bring your head within about 50 cm of Token or Gage and a card fades in over their head with their name and what they're doing (`doingTxt`). It's fully visible by about 34 cm and fades out as you back away.
- Cache tags: ar.js?v=56, world-loader.js?v=32.

## Headset build 5.7: Into the Forest (ar.js only, plus version tags)
- The headset front screen now has two buttons: **Tabletop** (the old table mode, renamed) and **Into the Forest**.
- Into the Forest shows an eight-sided patch of Gage's camp on the floor at life size. Gage's standing height (ik.Hc, 0.958 world units) is set to 1.60 m (5 ft 3 in), which makes 1 world unit about 1.67 m.
  - The patch is centered on his fire circle at (24.6, 4.75). It's 5 m across by default; the right stick sets it between 2.4 m and 10 m.
  - The lowest ground point in the patch sits on the real floor.
- You walk; there is no stick movement. Hold one grip to carry the camp (say, into a corner) and twist your wrist to turn it. The spot is pinned with a persistent anchor under its own key ('forestARwalk').
- The room dimmer goes no darker than 50% in this mode, so the floor stays visible while walking. The haze is lighter, and treetops are always shown.
- Gage's card fades in from 2.3 m away and is fully visible by 1.5 m. It floats above his tallest visible hair spike, measured once.
- Mode switch: A.mode ('table' | 'walk'); walk() checks it. The 8 octagon edges are clipping planes, and the creek water gets a matching cutout in its own shader (arO uniform).
- Cache tags: ar.js?v=57, world-loader.js?v=33.

## Headset build 5.8 (ar.js only, plus version tags)
- Into the Forest is now shown at two thirds of life size: GAGE_M = 1.6002*0.67, so Gage stands about 1.07 m (3 ft 6 in). Cam found life size much too large. The patch keeps its size on the floor (5 m across by default), so it now holds the whole camp, lean-to included.
- Floor fix: the camp's ground slopes about 3 degrees downhill. In 5.7 the patch's lowest point sat on the floor, which lifted the fire area 7 in to 14 in above it.
  - Now a flat plane is fitted to the ground in the patch (yb, ta, tb from walkCrop; floorAt()), and the whole camp is tipped (A.tiltQ) so that plane lies on the real floor.
  - Measured: the ground is within 2 cm of the floor everywhere in the patch.
  - The bottom clipping plane and the skirt follow the tilted plane.
- Gage's card range: fully visible by 1.4 m, gone past 2.0 m.
- Cache tags: ar.js?v=58, world-loader.js?v=34.

## Headset build 5.9: spirits of the forest (ar.js, functions/api/spirits.js, the brain)
- Lore (Cam, 2026-12-05): in Into the Forest the viewer is a spirit of the forest. To Gage it looks like a small aurora (green and violet); he isn't scared of it and doesn't see it as mystical, just not understood yet. He knew them as a boy, forgot, and the memory wakes with the first creator note asking him to remember the spirits (read even at night, once). Written into the brain as "SPIRITS OF THE FOREST", right after "CAM'S NOTES FROM THE WEBSITE"; the step 4 daylight rule names the exception. The finished one-time PENDING SUMMARY / PENDING PAINTS blocks were folded into one "DONE, NEVER REDO" line to make room (brain now about 63.7 KB of 65.5 KB).
- Gage turns to face you (faceViewer in ar.js, walk mode only): he notices you within 2.0 m (along the floor, real meters), after a 0.45 s beat, and lets go past 2.6 m. Head leads (up to 1.1 rad, pitch toward your eyes), body follows at most 1.7 rad/s with eased acceleration, and a small step in place while turning. Body turns only when standing and not walking; seated, crouched or working he turns his head only; asleep, nothing. It is laid over the page's pose just before drawing and put back in the draw's finally block (faceRestore), so the page's own yaw easing and the story are untouched.
- Spirit glow on your hands (spiritHands): an additive aurora billboard at each grip pose (controllers or bare hands), 16 cm across, opacity 0.16 by day up to 0.36 at night.
- Visits (visitStart / visitTick / visitSend): only when this browser has the site's admin key (localStorage forestAdmin, set once with #admin=<passphrase>); strangers are never logged. Posts to /api/spirits every minute and at the end, same id: secs, nearSecs, faceSecs, closestM, what Gage was doing, whether he was asleep. KV 'spirit:<id>', 60 days. The brain reads ?unseen=1 with X-Forest-Sync and posts {seen:[ids]} back.
- Cache tags: ar.js?v=59, world-loader.js?v=35.

## Headset build 5.10: pair a headset without typing the passphrase
- keeper.html (owner devices) has a "Pair a headset" card: "Make a pairing code" shows a six-digit code, good for 5 minutes, one use.
- The headset front screen (ar.js makeLanding) shows "Pair this headset as yours" when the browser has no forestAdmin key: a big number pad; six digits are sent to /api/pair, which answers with the device key, saved as localStorage forestAdmin (same as #admin=...). Once paired the screen says so instead.
- functions/api/pair.js: owner POST makes a code (KV 'pair:<code>', TTL 300); anyone POST {code} claims it once; 8 wrong tries per address per 10 minutes.
- Cache tags: ar.js?v=510, world-loader.js?v=36.

## Fireflies on screens, and the public world kept current hourly (2026-12-06)
- Fireflies: on screens they are drawn in the particle layer (FLIES_P in index.html, rendered into rtP after pScene, depth-tested against rtC's depth texture), so the pencil lines and the night grade no longer turn them into gray specks. The headset still draws the scene's own FLIES. Mirrored into the artifact.
- Public world: functions/api/world/patch.js (X-Forest-Sync) lets the hourly brain merge the "right now" into world:snapshot after each tick: world/state and gage/state fields (place, mood, needs, needsAt, plan, tick, lastTick, known, hobbies), new world/weather entries, world/features items. Brain paragraph "PUBLIC SITE". Cam's Sync button still brings the full archive. world-loader.js treats patchedAt/liveAt as fresh (v=37).

## Screen performance pass (2026-12-06, index.html; same picture)
Measured first (headless Chrome, CPU profile of the page's own work per frame; GPU numbers there are software and not comparable to an iPad). Page logic per frame went from about 103 ms to 53 ms by day with Gage, and from 78 ms to 40 ms at night with Token in bed, on that machine.
- Shadow maps are drawn once per frame, for the color pass (`renderer.shadowMap.autoUpdate` is off only between the color pass and the post pass, `needsUpdate` set just before the color pass). three.js had been redrawing every shadow map for the normal pass too: about 730 extra draw calls a frame.
- Static batching (`BT`, `btPass`, `batchTick`, called in `frame()` before the passes): still layer-0 meshes that share an identical material (compared setting by setting, `btSig`) are merged per 16-unit tile. Originals stay in the scene on layer 30 (`BT_HIDE`), out of every camera; `THREE.Raycaster.prototype.intersectObject(s)` is patched to include layer 30, so sight lines, seating and feature placement still hit them, and the batches themselves ignore raycasts. A watcher checks a few batches a frame and takes apart any whose originals moved, were hidden or changed material. Excluded: characters, `featGroup`, `GFIRE.parts`, transparent, ShaderMaterial, materials with `userData.occ` (the foliage dissolve uses each plant's own origin), anything not on layer 0 only. Draw calls dropped by about 20 to 55% depending on the view, with pixel comparisons showing no change. Off in headset browsers and with `#nobatch`; taken apart when `window.__arDraw` is set. Dev stats shows the batch count on the draw calls line.
- Token's blanket (`quiltFrame`): re-solved in bed only when a body part (head excluded) shifts more than 8 mm sideways, rises more than 4 mm above the last solve, or drops more than 25 mm; a breath (about 12 mm, whole body) no longer triggers it. The solver's tent pass uses a spatial grid (identical result, about 5x faster).
- Gage's mouth: face hits are sampled once on a 1.5 mm grid in the mouth's own frame and interpolated (was 30 raycasts into his face per rebuild, every 60 ms while chewing). Within 0.03 mm of the old shape.
- Sleep seating: the five downward rays test only meshes whose bounds are under the sleeper (outdoors the wide terrain is skipped; `G()` already gives the ground).
- Director sight lines: `occNear` keeps the occluders' world bounds with the 12 s list and gives each ray only those near its line.
Not changed: the passes themselves, resolution, shadow map sizes, any look-dev setting.

## Talking with Gage (headset build 5.11, 2026-12-06) — all free
- Cam chose free only: Cloudflare Workers AI (Whisper + @cf/meta/llama-3.3-70b-instruct-fp8-fast) within the 10,000 neurons/day free allowance, and Kokoro made in the browser (kokoro-js in a module worker, q8/wasm). Needs a Workers AI binding named AI on the tokensforest Pages project (GET /api/talk with X-Forest-Sync answers {ai:true} once it is on).
- functions/api/talk.js: owner-only POST of a 16 kHz WAV (or JSON {text}) ?visit=<id> -> {heard, reply, asleep}. Gage's sheet is in the file (from gage/bible plus Cam's notes); his "now" comes from world:snapshot (plan item at this minute, mood, threads, projects, weather). Asleep: he stirs and mumbles (12 words at most). Each visit's exchanges kept in KV 'talk:<visit>' (60 days) for the brain (brain step not added yet).
- ar.js: front screen "Let Gage hear you (microphone)" for paired devices (the permission is asked there, not in the headset). In Into the Forest hold A or X to talk (hand glow brightens while listening, Gage's card shows "…" then his words); the reply is spoken by Kokoro from his head's position (HRTF panner), quieter and slower when asleep; window.__gageTalk opens his mouth (hook in gageFace, index.html). Voice: localStorage gageVoice, default am_fenrir (Cam's pick); sampler at /voices.
- Cache tags: ar.js?v=511, world-loader.js?v=38.

## Headset 5.12: the forest floor stays textured (2026-12-06)
- The page's forest floor is procedural (procGround: material.userData.proc, no texture map), so bake() fused it into flat brown vertex color; every rebake (drift etc.) showed the live textured floor for a few seconds, then brown again. bake() now skips materials with userData.proc, so the floor always keeps its shader (Cam wants the textured look). Costs some fill rate on the Quest; the plain ARGround sheet still sits behind it.

## Headset 5.13: Gage's voice comes sooner (2026-12-06)
- The Kokoro worker tries WebGPU first (fp32; a 15 s warm-up limit, else WASM q8), warms up with a throwaway "Hm." on entering, and each reply is split into sentences that are made one by one and queued back to back (T.srcs), so he starts speaking after the first sentence. talk.js asks for a short first sentence and at most 35 words. The help card's last line shows the voice chip and the last sentence's time.

## Headset build 5.14
- Into the Forest is now shown at 60% of life size: GAGE_M = 1.6002*0.603, so Gage stands about 0.96 m (3 ft 2 in). Cam asked for 10% smaller than two thirds. The patch stays 5 m across on the floor.
- Cache tags: ar.js?v=515, world-loader.js?v=43.

## Handover: the dev chat now owns the headset file too (Cam's call, 2026-12-06)
From here on, every change to the site, ar.js included, comes from the dev chat. The headset chat makes no more edits. What it decided with Cam, still to do:
- **Quest 3 only from now on.** Cam picks up a Quest 3 on 2026-12-06. When he's ready (not before; he's still testing on the Quest 2), freeze the then-current ar.js as the Quest 2 legacy build and put a "Quest 2 (legacy)" link on the headset front screen. All new work targets the Quest 3.
- **First Quest 3 steps:**
  - Have Cam read the fps on the card in both modes.
  - Raise the framebuffer scale from 0.75 to 1.0.
  - Give Token and Gage small live sun shadows (baked shadows only cover the still forest).
  - Retune the night dimmer and the color grade for color passthrough.
  - Check whether the Quest browser exposes depth sensing or plane/mesh detection to web pages; if it does, real furniture could hide the camp and the camp could snap into a real corner.
- **Surfaces (Cam approved the direction): hybrid procedural PBR.**
  - At load, render tileable color, normal and roughness maps procedurally (bark, soil, stone, grass, weathered wood, canvas) into one texture array.
  - Sample them triplanar with mipmaps, keyed by a per-vertex material ID, so the fused forest stays at 2 draw calls.
  - Add only 1 or 2 octaves of live noise for broad variation (moss, damp ground).
  - Start with bark, soil and stone, and measure the fps cost before adding the rest. Keep the baked sky, sun and lamp lighting on top.
- **Into the Forest scale is Cam's choice:** 60% of life size (GAGE_M = 1.6002*0.603), patch 5 m across. The ground is fitted with a plane and tipped 3.3 degrees so it lies on the floor (yb/ta/tb, floorAt, A.tiltQ).
- **Testing:** the IWER emulator setup (Quest 2 profile, Playwright, swiftshader) was in the headset chat's workspace and is not in the repo.

## Quest 3 surfaces: hybrid procedural PBR (headset 5.16, 2026-12-06)
- `ar.js` reads the page's own procedural maps back (`window.__arKit.PBRTEX`, `TRI_SCALE`) into two 512 px `DataArrayTexture`s with mipmaps: color + roughness (alpha), and normals. Built once per page (`A.surf`, about 0.7 s on a desktop).
- Every fused vertex carries `surf = (layer, scale)` from its source material's `triSet`/`tri`; −1 means plain color. Still two draw calls. A negative scale means "detail only": the texture is divided by its own 1x1 mip so a tuned base color stays (Token's trunk, the home tree's upper trunk and roots, the ground sheet).
- `surfMat()` patches the bake and ground materials: triplanar color, whiteout-blended triplanar normals for the sun, two octaves of live value noise for broad variation. Baked sky, sun and lamp light stay on top. Roughness is in the array but not used yet (Lambert).
- On by default only for a Quest 3 / Quest Pro user agent; `#arpbr` forces it on elsewhere, `#arpbr=0` off. Layers: bark, soil, rock; `#arsurf=all` adds wood, cloth, moss, metal (measure fps first, per the plan).
- Testing without a headset: IWER (`npm i iwer`, `build/iwer.min.js`) inlined in a Playwright init script with `new IWER.XRDevice(IWER.metaQuest3).installRuntime({forceInstall:true})` and a Quest 3 user agent; click `#arGo`; read `window.__ar.bake` / `__ar.surf`. The XR view is not on the page canvas: render `__ar.bake.meshes` with a second WebGLRenderer to look at them.

## Gage's day in the headset (headset 5.20, 2026-12-06)
- Landing button "Gage's day" (`#arStory`): picks the newest whole day whose recording exists (HEAD `audio/gage-<day>-<fnv(text)>.mp3`; a day retold since its recording waits for the next night's), starts the page's narration from the tap (`__forest.play`) and enters Into the Forest with `A.story` set. `start()` no longer stops the telling when it was asked for.
- `storyStep()` (each frame in walk mode): once the telling has started, it watches Gage's world position; when he leaves 80% of the patch radius, or settles (still 1.6 s) more than 1.5 units from where the patch was last centered, a black veil (camera-attached sphere, depthTest off) fades in, `storyMove()` re-centers `WALK` on him, stands you on clear ground 1.4 m from him (in front of his face first; `OBST` footprints, creek below y −0.35 and steps over 0.45 refused), turns the world so you face him, unbakes, and the veil lifts once the patch has rebaked (or after 3.5 s). After the telling ends you stay put. Trigger pauses and resumes; the card shows the day and its state. Leaving the session stops the telling and puts `WALK` back on the camp.
- The page passes `OBST` in `window.__arKit` for this.

## Quest 3 rewrite, step 1: the page's own look in the headset (5.25, Dec 6)
Cam: "re-write the VR mode optimized for a quest 3 headset. Disregard what the look ended up with us trying to optimize the world for the quest 2 ... Use the standard iPad/desktop look and adapt that to look as close as possible in the quest 3."
- `A.natOn` (Into the Forest on Quest 3/Pro; `#arlook=old` brings the fused copy back, `#arlook=page` forces the new path on any headset). The card says "page look".
- In this mode `bake()` only hides what is off the patch or veiled; nothing is fused, no stand-in ground sheet (the page's real ground stays), no per-point relight.
- The sun keeps its shadow map (page's own 22-unit shadow camera, redrawn every other frame); the page's PCSS chunk is swapped to 6+12 lookups for the session (`A.save.shChunk`, restored on exit).
- The three lamps/fires nearest the patch middle stay on (no shadow maps of their own); the rest stay off.
- 4x MSAA and foveation 0.25 as in 5.23.
- Emulator: no errors, 438 draw calls, about 720k triangles a frame (both eyes + shadow pass) on the 50 ft patch. NOT yet measured on the real headset.
- Step 2 (not done): the page's ink lines, hatching, haze and grade live in the full-screen post pass, which the headset does not run. Plan: rebuild them inside the materials (or a cheap per-eye pass if the frame rate allows). Tabletop still uses the old fused path.

## The Quest 3 version (vr.js), started Dec 8 at headset build 6.0
Cam: "put a bookmark in this and write the VR version of Token's Forest optimized and taking full advantage of effects with the quest 3. Start with the current iPad/desktop version".
- **Bookmark:** branch `bookmark-2026-12-08` (commit 8c4ce32): page build 2026-12-08 b, headset 5.31, artifact version 1796778347-dfa7. (Tag pushes are refused by the proxy; use branches.)
- **Split:** `site/vr.js` holds everything about how the forest is DRAWN on a Quest 3; `ar.js` is the shell (session, floor fallback, controls, card, talking, Gage's day, the patch and what is hidden) and calls `window.__vr` (`init(A, VER, Q3)`, `bench`, `off`, `glow`, `lamps`, `ground`). Quest 2 and the tabletop still use the old fused path in ar.js.
- **What the measurements said** (logs 3XJEDR, VT6KTN, PGR5EK, Quest 3, 50 ft patch, night): plain surfaces 87 fps; page surfaces 15-21; the page's procedural ground alone is the big cost (62 with it hidden); real point lights per pixel cost about 20 fps; the page's night soft-shadow search is expensive, the plain filter nearly free.
- **What vr.js does now:** every MeshStandard material gets a light Lambert twin (same color, map, vertex colors, alpha) + the page's surface picture (`userData.tri` set from PBRTEX, 3 lookups) + lamp light per vertex (6 brightest lit point lights, picked every frame; per pixel on the ground only); the page's ground is painted once from above into a 4096 px picture (repainted when the patch moves); sun/moon shadows with the plain filter, map redrawn every 4th frame; a halo sprite at each lamp and fire sized by intensity; 4x MSAA; a self-test once per build (key `forestVR1`) that keeps shadows if they hold 70 fps and sends the log. `#arpick=0..3` forces a setup, `#arbench` reruns the test, `#arlook=old` is the old fused look.
- **Next, in order** (each needs a frame-rate reading from the real headset before the next):
  1. Normal detail (bump) from the same surface pictures, where the frame rate allows.
  2. The page's ink and paper look inside the surfaces: hatching in shade drawn in world space (stable in stereo), the paper tint and grade as a per-pixel curve (free).
  3. Distance haze matched to the page; light shafts and dust motes as cheap sprites; fire sparks and embers.
  4. Ink outlines on the two characters (inverted hull), then on near objects if there is room.
  5. Wind sway back on plants (the light twins dropped the page's vertex sway).
  6. Passthrough edge: the patch blending into the room instead of a hard rim.
  7. Tabletop mode on the same path.

### Headset 6.2 / page build 2026-12-09 d (Dec 8, measured over USB on the Quest 3)
- Lamp and fire light: 561 of 592 drawn objects (characters too) carry the page's plain Lambert/Phong surfaces, which had no lamp light. `lampChain(m)` in vr.js now adds it after each surface's own shader edits (`m.__lc` holds what to restore; `lampSweep(true)` every 3 s picks up new surfaces, `lampSweep(false)` on leaving).
- Joining: the page's own batcher (`BT`, `batchTick`) runs in the Quest 3 look when `window.__btVR` is set by ar.js (off with `#arjoin=0`). There it (a) folds each object's color into a `color` attribute so objects differing only by color join (`btFoldMat`, `b.fold`, `b.cols`), (b) includes the camp's `featGroup`, (c) uses one 64 m cell. ar.js `bake()` and vr.js `nbApply()` call `window.__btAll(false)` first.
- Result at 50 ft, lamps + sun shadows: 421 objects in 32 batches, draws per pass about 400 -> 160, 77 -> 81 fps (with lamp light now on everything). Artifact mirrored at version 1796793123-06ef.
- Still drawn alone: 54 metal objects (`userData.occ`), characters, transparent things. Next in the plan: normal detail; ink/hatch/grade; haze, shafts, motes, sparks.

### Headset 6.3 to 6.5 / page build 2026-12-09 f (Dec 9, measured over USB)
- 6.3: lanterns and lamps give half their light in the headset (`userData.fire` marks the two fires, which keep theirs); materials with their own `envMap` (Gage's lens, "Sphere_3") keep the page's Standard surface.
- 6.4: sun shadows. The page's `getShadow` (PCSS chunk) cost 33 fps on the Quest even by day (no shadows 87, with 54, a single lookup still 61). Under `#define VR_PLAIN` (added by vr.js to every surface it touches) the function is five lookups. `renderer.shadowMap.autoUpdate` is off in the Quest 3 look and ar.js asks for the shadow picture every second frame (`renderer.shadowMap.needsUpdate`; `light.shadow.needsUpdate` alone did nothing). `nbApply` only parts the joined objects when surfaces really swap, so each setup is timed joined. Result at 100 ft: lamps + sun shadows 77 fps, no shadows 86.
- 6.5: contact shade (`groundAO` in vr.js, off with `#arao=0`): two 1024 px half-float pictures from the ground camera (ground height; lowest still object over it, drawn with GreaterDepth and depth cleared to 0), then one pass darkens the ground picture within 0.34 m of anything lower than 0.5 m over the ground. Objects themselves get no occlusion yet; characters are left out (they move).
- USB notes: after a page reload the first "enter" click fails until `window.__arKit` exists (the page stalls ~40 s building the world); if no frames run, the browser is not in front: `OPEN https://tokensforest.com/#gage&arbench`. The bridge gives up on a JS call after about 30 s.

### Dec 9 evening: F/L readouts, the spirit's glow in playback (headset 6.6, page build 2026-12-09 j)
- F toggles a frames-per-second readout, L a load timer (first inline script in index.html; `window.__loadedAt` is set when the boot screen goes). Both off by default, top left.
- Spirit paths: ar.js `visitTick` notes head + both glowing hands in forest coordinates twice a second while live (`V.trk`, rows `[tenths of a second, head xyz, hand xyz, hand xyz]`), sent with each visit post (`trkFrom`, `trk`, `upm`). `/api/spirits` keeps `strack:<id>` (no expiry) and `stracks:index`; public `GET ?tracks=1` and `?track=<id>`.
- Page: `SPIRIT` block before `frame()`: `spiritAt(T)` finds the path sample for the hour shown (live or replay), `spiritDraw` renders the aurora into the particle target after the fireflies, `spiritStep`/`spiritRestore` lay Gage's head/body turn over his pose (port of faceViewer). Only visits made on headset 6.6 or later have a path. Not shown inside the headset.

### Dec 9 night: load freeze, pause button, lanterns (page build 2026-12-09 n, headset 6.7)
- Load freeze (Cam's laptop, "artifact isn't responding"): profiled with CDP (`/tmp/prof.py` pattern: Profiler over page load, long tasks from `__LOG`). `tokenEyes`/`tokenLids` fired ~19,700 rays through three's Raycaster against 12k triangles each: 16 s in the test browser. Now `fastHit` (per-direction 48x48 grid + Moller-Trumbore on the raw array), 0.3 s; `#eyecheck` compares every ray with the old way (0 differed).
- First frame: `renderer.compileAsync(scene, camera)` before the first `frame()` (15 s cap; `start` event in the log). No gain measurable in software GL; unverified on real hardware.
- Pause: `#pauseBtn` (made in the first inline script, top right, z 99998), `window.__paused`; `pauseEdge()` at the top of `frame()` stops all work, shifts `RP.t0` and pauses `NAUD`/speech.
- Lanterns: `LAN_K = 0.5` in `stageLights` (LANTERNS, CARRY, TLAN pools, key-light candidates). vr.js no longer halves (the page's value is already half).

### Visitor notes opened up, mail bucket, first letter (Dec 9 night, page build 2026-12-09 q, letters.js v2)
- `/api/letters`: no sign-in needed. A visitor gives a name (optional); identity is `anon-` + SHA-256(salt|IP) (IP never stored); 3 a day, 5 waiting each, 300 waiting in all; hidden `website` field is a spam trap. Still nothing reaches Token or Gage until Cam approves at /keeper. Google sign-in path kept if `GOOGLE_CLIENT_ID` is ever set.
- First letter: `FIRST` in the function (id `first-from-cam`, to both, approved), seeded into KV on the first public GET (`letters:seed1`). Text includes "They can see you from the stars."
- `site/letters.js`: `#noteBtn` (notepad and pen, under the pause button, z 99997) with hover/focus box `#noteTip`; opens the notes panel, whose form now needs no sign-in.
- Page: mail bucket by the visitor stump (`window.__mailBucket`), up to three letters standing in it by the count from `/api/letters`. `LAN_G` = ground storm lanterns a third dimmer again.
- Not done: the brain was not told about the bucket (it already reads `/api/letters` and files approved notes as `inbox/web-<id>-<who>`); replies need `NOTES_KEY` set in Cloudflare.

## Dec 9 late (page build 2026-12-09 y)
- `driftLog`: grain along the trunk (u = length), buttress lobes + short root stumps (`RT`), sideways bend, flat seat only near the sitter (`cutAt`). `#oldlog` still shows the bark log.
- Coal bed: `coalBedGeo` / `coalBedMat` replace the flat ember cylinder for both fires; the color the fire code sets on the material is read as heat.
- Writing: the Pencil prop is placed by its point (`pr.tip`, `pr.pn`) and aimed through the hand; lap writing has the other hand on the book's edge. Hands have no finger joints.
- `limbSleeve(upper, lower, o)`: a skin/cloth tube rebuilt when the joint moves. Token: arms + legs (`tokenRework`, also reshapes the shell via `kz` and adds `ShellPlates`; `#oldshell` skips all of it). Gage: cloth shirt sleeves replace the rigid cups, skin sleeves on legs, brass sleeve piece hidden (`gageRework`; `#oldjoints` skips). `jointShrink` draws the molded joint balls in.
- Gage hair: cap lower at sides/back (`lw`), locks 15% smaller.
- Earlier the same day, not yet noted here: FXAA final pass (`#noaa`), V key shows `BUILD`, Gage's standing stance (`hStand`), `#who` moved left of the pause button, halo occlusion test.

## The author pass and the end of staleness (2026-12-15)
- Cam found the forest stale (projects stuck at 88-99% for weeks, ~40% rest/read, nothing happening without his notes). Fix: a nightly scheduled task "Forest author: nightly brief (Token's Forest)" (trig_015ht3UZZYkWRkNmNX3JDa9C, 3:41 AM Chicago) writes world/arc: chapter, each character's goal and "change that can't be taken back" for today and the next two days, timed world events (features added to world/features by the author), rulings on stuck projects (done / test today / pivot / drop), real sky and forecast, and a forCam note.
- Chapter I "The forest awakens" ends on the solstice, Dec 21, 2026; Cam's climax: Token and Gage meet face to face by that evening. Standing ruling: Gage's compass is done.
- Brain (hourly) now reads world/arc first; new sections AUTHOR'S BRIEF, FINISHING (milestones, nothing above 90 for 3 days without a decisive test), EVERY DAY CHANGES SOMETHING (one irreversible change per awake day, rest capped). Trimmed to make room: the third food bundle (eaten), the cliff-discovery part of WEST AND SUNDOWN, most of LIGHT WITHOUT GIFTS. Brain is 62.6 KB of 65.5 KB.
- Token's drive (world/bible) gained THE BOOK: his "What I hold" beliefs written as illustrated pages in acorn ink, first pages sewn between bark covers by Dec 21. Pupils stay Cam's to bring (needs creatures the page can draw: DEV work, Chapter II at the earliest).

## Dec 10 to Dec 18 (site/index.html unless noted; all mirrored to the artifact)
- Hands and props: `handGrip` (fist round the pencil or wrench), `penHeld`, painting props (`PROPS.Sheet`, `PROPS.Brush`), Gage's wrench shown only while he uses it.
- Cave shots from inside (`caveShot`). Sundown shots and their warm grade only under a clear sky (`sunsetVigil`, the `sun-` grade test on `WXS`).
- Narration: the sky is re-read when its cue changes; `standOff` keeps the two apart unless the text has them together; frame loop has a generation token (`frameArm`) and a 4 s watchdog.
- Token's eye sockets (`SOFT` profile). Kite motion for Gage (`kiteRig`, `case 'kite'`, `#kite`).
- Rim light: the world keeps `rimColorW`; the characters' `rimColor` and `rimDir` are borrowed at night from the nearest lit lantern or fire (search "Motivated rim").
- Gage's voice: `am_eric` at 0.80 on every device (ar.js, voices.html).
- Headset 6.8: the card shows what was heard ("You: ..."); `functions/api/talk.js` drops garbled repeats (`garbled`). Headset 6.9: `comeTick` (ar.js) tells the page where the spirit is (`window.__come`), `spiritCome` (index.html) walks Gage over once a visit, and `talkGreet` has him speak first (`/api/talk` with `{greet:true}`). Not recorded for replays.
- Trembling feet (12-18): two causes, both in the foot-to-ground code after `fastBox(P.LegL, bb)`: the height follow was loose enough to chase the foot planting (now `e*0.2` when not walking), and planted legs fell into a two-frame swing with the motion's easing (now blended with the previous frame's planted pose, `rg.pq`). Found with a fake 60 fps clock: /home/claude/test_trem3.py in the working session (override `performance.now`, call `__arKit.frame()` in a loop, count frame-to-frame reversals).
- Training slope (12-18): `SLOPE` and `HILL` are part of `H0`, centered (33, -15), 1.9 high, long west face. `PLACES.slope`; `spotFor` sends Gage there when his plan says slope, hill, glide, test run. Feature kind `slope` draws nothing (a marker for the brain).
- Paintings (site/paint.js v12, also in the artifact): skill `SK = 1 - exp(-n/38)` from the painting's number (`p.n`, set in `collect`); `ST` steadies the brushes; `formed` gives a thing a light side, a shadow side and a cast shadow; graded sky and ground tones from SK 0.4 unless he left the paper bare. New subjects: jar, box, pebble, the cord that hangs straight, the hump of water, the burned leaf. Details given in later sentences are read from `env.full`. The painter is still a keyword reader: anything he paints that it has no word for comes out as a color patch. The lasting fix is the image generator (see "Pinhole pictures"), not approved yet.

## Dec 18, afternoon and evening
- Load: the embedded fallback copy of Token's model is gone (page 7.4 MB to 3.9 MB; `tokLoad` retries token_pm.js). The L timer lists load stages (`window.__ldMark`). The other four models are still embedded as text; moving them to files is the next step if downloads are the slow part on Cam's laptop.
- Low sun and dusk (picture shader): `fogT` is the sky's own color at any hour; `lowSky` turns the sky-light grade on with the low-sun grade (`todK`), eased on near things; `against` darkens what stands toward the sun; firelit (warm) pixels are spared; a contrast curve while `duskAir` lasts.
- Fires: `GFIRE.light` and Token's fire light about three times stronger; Gage's is halved in the headset (`window.__inHeadset`).
- Token's lamp: `ORB`, `orbBuild`, `orbPark`, `orbStep` (parked in his home by day, with him after dark: in hand walking, set down standing).
- Token's eyes: the rim is on layer 0 (graded like his skin; `#rimglass` for the old way); corneas are a sphere cap with even normals (`#oldlens`); the ground half of `CORNEA_ENV` is dark.
- Forest photos (functions/api/photoreal.js, site/photoreal.js v11): the page sends `seen` (who is really in frame, `seenNow`); an empty frame gets `EMPTY_LEAD`/`EMPTY_TAIL`, no scene text and no reference photos. Token's reference is `sketches/token_sheet.jpg` (head from the real-time model, the old photo from the neck down); every "helmet"/"visor" wording is gone.
- Headset 7.0 (ar.js v700, functions/api/talk.js): talk with Token too. `?who=token`, `SHEET_TOKEN` (same THE SPIRITS paragraph as Gage's), `talkWho` (the nearer one), `tokenVoice` (bm_fable, 0.9), `faceTok` (Gage's head-turn code run on Token).
- Headset 7.1: spoken orders. talk.js `command()` (a second small call, gated by `MAYBE_CMD`, strict JSON) returns `do`; ar.js `setCmd`, `gazeGround`, `cmdTick`; index.html `spiritCmd`, `cmdTarget`, `window.__fireCmd` (read by `gageFire` and `fireAll`). Tested on the page with faked orders (/home/claude/test_cmd.py in the working session); the order reader and the headset are untested.
- Memory of the talks: `/api/spirits?unseen=1` now attaches `talk` (the lines kept under the same visit id) to each visit; the brain's SPIRITS OF THE FOREST section gained a TALK paragraph and Token (2026-12-18). `/api/talk?recent=1` also exists (owner or sync key).
- One-time scheduled task "add the training slope to the world's features" (trig_014vskEEuYCwYsUYvEhBY4bB, 2026-12-18 21:12 Chicago).
- Not done: god rays and cel shading in the headset (needs in-material toon bands, an ink edge and shaft geometry; the desktop look is a full-screen pass the headset skips).

## Dec 18, night
- Headset 7.2 (ar.js v720): in "Into the Forest", flick the LEFT stick left to move the walk-in patch to Token's home (2.2, -1.2), right to go back to Gage's camp (WALK0). Untested in a headset.
- Hourly brain prompt updated twice (64,225 bytes of 65,536): the spirits' TALK paragraph (Token included), and a built-in "training slope" line in the world list (workshop item whose doing names "the slope"). Working copy: /home/claude/brain/brain_v3.txt (private workspace only; it holds secrets, never commit it).
- The one-time task that was to add training-slope-1218 to world/features ran but wrote nothing; the brain line replaces it.
- Headset 7.3 (ar.js v730), walk mode controls: either stick moves you (free roam; the patch is laid again around you when you are 40 to 80 percent of its radius off center), right stick sideways = 30 degree snap turn, stick click = hop between Gage's camp and Token's home (campHop), trigger = cut-away of Token's tree at 1.25 m above his floor (peekSet: a local clipping plane on the HomeTrunk and Burrow materials only), grip + stick = resize the patch. A roamed patch is never pinned as the room anchor. Cut-away verified by page render (test_peek.py); the stick controls are untested in a headset.

## Dec 19 and 20
- Rim on characters lowered (TOKEN_MUL 1.35 + 0.25*nightK). Outlines: rtN has its own depth texture; hidK in the picture shader drops normal-edge lines that lie behind what the color pass shows (wing canvas).
- Token's lamp (ORB): no shrink/grow on jumps; orbClear/orbFree pick clear ground to set it down; paper is MeshStandard with its texture as emissiveMap (2.7*k) and a view-facing boost in onBeforeCompile; rebuilt model (pinched globe, knots, collar, foot ring, bound stick; ropes and wood merged into one mesh each).
- Token's closed eyes: EyeRim hidden while lids are shut; lid normals blended 68% toward the head's radial normal.
- Tremor after cuts: footDy lands at once inside window.__snapT; startReplayNow opens a 250 ms snap window and arms PRE (animPre): the pose is run 60 extra eased turns on each of the first three frames and once when the window ends, and legs keep easing through the window (__legEaseT). Measured with /home/claude/test_trem10.py (leg travel in first 50 frames: 276 -> 54 over 32 moments). #nopre turns it off.
- Daily sync: functions/api/world/merge.js (X-Forest-Sync, public docs only, never removes) + scheduled task trig_017GMrdQ3pBgqm5DmPcYGW3H at 5:13 AM Central. The task's prompt holds the sync key; never copy it into the repo.

## Dec 21
- Gage's fire light 0.25x (GFIRE.light), standing storm lanterns LAN_G halved, Token's lamp light LAN_K 0.25 (LAN_K drives ONLY Token's lamp) and its paper glow 1.35*k. Token's lamp casts shadows (orbShadow: point shadow 512, 8 m, every third frame, off in the headset; #noorbshadow).
- Narration light: lightClock changes the light only when the shot changes (a spoken hour waits for the cut); cutGrab makes a plain cut, not a dissolve, when dayAmt differs across it; KICK/KEY/ORB.k land at once inside __snapT.
- Low-sun grade (lowSky) cut to 10% within 5 m. Did NOT fix Cam's "filled in / ground brighter than characters" low-sun shot: a daytime bounce light on the subject was tried and made almost no visible difference (removed). Open.
- Test harness rebuilt after a workspace reset: /home/claude/harness.py (opens index.html#dev with forestWelcomed set), t_base.py, t_lamp.py. Not in the repo.

## Dec 21, late: headset 7.4 (stutter while Gage answers)
- Cam: screen stutters and shakes while Gage comes up with his answer. Unmeasured suspect: Kokoro on WebGPU sharing the chip with the picture (site has no COOP/COEP, so the wasm path is single-threaded).
- ar.js 7.4: `voiceWatch` times frames while a reply is voiced vs at rest; `voiceDone` logs to `A.talk.jankLog` and localStorage `voiceJank`; if dev is webgpu and frames collapse (avg > 1.35x rest, or > 12% late) it sets localStorage `voiceDev = 'wasm'` and restarts the voice worker on the processor. `voiceDev = 'webgpu'` forces it back.
- NOT verified on the headset. USB bridge: restarting it replays all of cmd.txt (its done-list is in memory), so empty cmd.txt before starting it (old list saved as cmd.old.txt). The bridge only talks to a tokensforest.com tab; `js/mon.js` reads frame timings and the jank log. OPEN did not create a tab with the headset off the head.

## Dec 22: MAX (headset 7.5b)
- Cam: "feel the ceiling" of the Quest 3; a VR version called MAX that is the exact desktop picture; stress test first, obvious fixes.
- index.html: `MX = window.__maxEyes()` in frame(): the whole render section loops once per eye (`EYE.set(camera)`, `maxRes`, final pass through `maxOut(EYE)` into that eye's part of the XR target). Simulation and shadow maps once a frame. `frameArm()` does nothing while `window.__maxOn`. `#maxfake` draws the two-eye path side by side on any device (tested in the harness: /home/claude/t_max.py). `BENCH` is in `__arKit`. `window.__maxLean` rests quilt/fabric/notebook solvers.
- ar.js: MAX block near the end (`M`, `MAXLV` levels, `maxTick`, `maxStart` immersive-vr, `maxStop`). Button `#arMax`. A/X level, B/Y card, stick click sharpness, trigger other camp, both grips = sweep (`MAXSW`, 7 s each) then POST to /api/report (`where:'max'`; read with GET /api/report?recent=1 and ?code=). Also `localStorage maxStats`; `__ar.max.setLevel/setRes/sweep/report`.
- NOT yet run on a headset: adb showed the Quest as `unauthorized` all session (Allow USB debugging prompt not accepted). Bridge scripts ready: js/maxstat.js, js/maxgo.js.
- Not mirrored to the artifact (index.html hooks only matter with ar.js, which is site-only); the next mirror2 run from an older base will carry them.

## Dec 22, night: live weather (BUILD 2026-12-22 b)
- Cam watched a thunderstorm come in from the north that the artifact did not show; asked that his neighborhood be the official weather, with storms shown as they approach in real time.
- functions/api/weather.js (`/api/weather`, cached 60 s): observed, not modeled. 14 airfield reports around Dallas (api.weather.gov stations: TS, VCTS, "LTG DSNT N" remarks), NWS storm warnings (eventMotionDescription = tracked points and motion), Open-Meteo only as fill. The spot is rounded (32.74, -96.86): never put the street address in the repo. Output is shaped like a world/weather entry plus `storm:{bearing, km, strength, severe, movingFromDeg, movingKt, etaMin}` and `live:true`. "Here" (thunder true) only when a field within 8 km reports TS or a sign is within 7 km; rain here comes from fields within 9 km.
- Page: `wxLivePoll()` (site only, every 75 s) -> `WX_LIVE`; `wxAt` prefers WX_LIVE, then `world/weather.live` (under 40 min old), then live-marked log entries, then the log. Sky shader `stormBank()` + uniforms `wxStorm`, `wxStormF`: a bank on the storm's horizon (world x = east, -z = north) that climbs with nearness, strokes inside it, far thunder through `__thunderQ` entries `{at, vol}` (3 s per km, silent past 26 km). Label adds "storm 7 mi N". talk.js adds the cached live report to the weather line.
- Tested: endpoint against the real storm of Dec 22 (matched Cam's view); harness renders day and night (/home/claude/t_storm.py, `window.__wxForce = {storm:{bearing, km}}`). Not watched on a real device.
- Artifact: page mirrored (version 1797997189-4a9d). The feeder task that would copy /api/weather into `world/weather.live` every 15 minutes was BLOCKED by auto mode (scheduled task write); needs Cam's approval. Until then the artifact shows the brain's hourly entry only.
- mirror2.py now widens its anchor with unchanged lines until unique.

## Dec 22, late: MAX 7.6 after Cam's first run
- Report AD8456 (GET /api/report?code=): level 0 at full size = 10 fps, processor 134 ms a frame, 5,029 draws, 5.8M triangles; color pass 108 ms, lines 21 ms. Processor-bound on draw submission. `BT.on` is false on Quest, so nothing was joined.
- 7.6: tuned levels set `window.__btVR` (the fold joiner now also runs under `window.__maxOn`), mirrors refresh every 3rd frame (`MX.reflSkip`), MAX starts on level 1. Harness (t_join.py, #maxfake + __maxOn driven by hand): draws 5,391 -> 1,733, picture unchanged. Not yet measured on the headset; no graphics-chip timing exists (no timer extension), so pixel cost is unknown.

## Dec 22, 11:30 PM: stale pages, and "everything goes everywhere"
- Cam's second MAX run was still build 7.5b level 0 (report U25QPM): the headset tab was never reloaded. Fix: deploy.yml stamps `__FOREST_COMMIT__` in site/index.html and writes site/build.txt; the page (`FOREST_COMMIT`, `window.__fresh`) reloads itself when /build.txt differs (5 s after load, on tab return, every 5 min; never during a headset session, story or replay). The artifact keeps the literal placeholder, so the check is off there.
- STANDING RULE from Cam (12-22): "Automatically make artifact updates push to all the sites". Every page change goes to BOTH tokensforest.com and the Claude artifact in the same piece of work, without being asked ("pla" is now the default). Last mirrored commit: 580fceb (artifact BUILD 2026-12-22 d). Mirror with `python3 /home/claude/mirror2.py <last mirrored commit> /home/claude/art/index.html`.

## Dec 22, midnight: MAX 7.7 (probe)
- Report MB22EZ (7.6, level 1): 4,893 draws, processor 180 ms a frame, color 140 ms, lines 32 ms. The frame counter was clamped at 10 (dt capped at 0.1 s): real rate about 5.5. Fixed in 7.7 (`rdt`).
- For scale: Into the Forest on Dec 9 ran 74 to 84 fps with 106 to 404 draws and 7 to 8 ms of processor on its cropped patch. The harness shows only about 900 draws at Gage's camp joined (2,372 meshes in the scene, textures never finish there), so it cannot stand in for the headset.
- 7.7: `maxProbe()` takes one frame apart 14 s and 44 s after entering MAX or changing level (draws, triangles and ms per render pass; objects by kind; why loose objects did not join; joiner state) and sends it with the report (`probes`). `BT` is in `__arKit`.
- Next: read the probe, then cut what it names (likely far-off loose objects and whatever stops joining once textures are in).

## Dec 23, 00:30: MAX 7.8 after the first probe (report SUHFW3)
- Probe facts: a normal eye's color pass is about 20 ms for 400 to 500 draws and the line passes 4 to 8 ms, so draw submission is NOT the limit any more. Marked render time is about 47 ms a frame while the frame rate is 8: the rest is waiting, most likely on the graphics chip (pixels: 3 MP an eye, several full passes, 48-sample soft shadows), unmeasured. The first color pass of both probed frames took 3.5 and 3.8 SECONDS (cause unknown: texture uploads, shader builds or re-joined geometry; the spike log will say). 300 objects were blacklisted by the joiner when their textures arrived (`pbr` went true between probes).
- 7.8: joiner no longer blacklists on a material swap and re-passes within seconds; in MAX it waits for `__pbrDone` (up to a minute). A spike log (frames over 350 ms: parts, new programs/textures/geometries). `logic` mark (page work before drawing). Median frame times. MAX runs a 40 s measurement by itself 30 s after the first entry of each build (`MAXDIAG`: full vs 55% size, color only, shadows held, no lines, no smoothing, no particles), reports (`why:'diag'`), then auto-sharpness steps the eye pictures down until the middle frame is under 36 ms.

## Dec 25: the leaves keep north Texas' calendar (BUILD 2026-12-25 a)
- Cam: tree leaves were green while Kessler Plaza is in fall color with leaves starting to drop; wanted more leaves on the ground.
- `seasonFoliage(ms)` -> {turn, drop, fresh, grass, air}; `seasonTick` (each frame, applies only when a quantized step changes) lerps the shared Color objects of `mats.leaf, leaf2, leaf3, leaf4` (four kinds, picked by `leafM(i)` for crowns, the oak feature and saplings), `mats.bush` (dulls only) and `mats.grass` (winter straw). toPBR shares the Color objects, so the textured materials follow. `window.__seasonForce = Date.UTC(...)` tests another date. Ferns (a clone) stay green.
- Ground: `seasonLeaves` now starts Oct 15 and is full by Christmas; a third leaf layer comes in once uLeaf > 0.5. Air: `wxLeaves` uses `seasonFoliage().air` (peak mid December).
- Not modeled: bare branches. Crowns keep their shape as leaves drop; they only brown. Checked in the harness (t_leaf.py), day only.

## Dec 26: gray story shots, blown-out face, rake and broom (BUILD 2026-12-26 c)
- Cam: two midday story shots of Dec 25 "glitched out" (everything but ground and sky flat gray); Token's face blown out at night indoors with black squiggles round his eyes.
- Cause of the gray: the day paper wash kept a surface's hue only above brightness 0.12 (`smoothstep(0.12,0.45,mx)`); under the low winter sun figures are in their own shade all day. Now the hue holds to near black (`shadeK`), shade a little deeper and cooler. This is also the unsolved "filled in" note of Dec 21. Reproduce any story moment in the harness with `window.__forest.moment(who, iso)` (/home/claude/t_narr.py).
- Night grade: `hi` (kept as bare paper) only for truly full-bright pixels; lamplit amber capped; character rim cut 75% indoors (`roomAmt`). EyeRim is on layer 2 (not in the line pass); `#rimlines` puts it back. The face close-up itself was not re-shot (the director chose other angles).
- Gift kinds `rake` and `broom` (makeTreasure, HOLD_WORDS, BIGK, feature kinds); a gift whose words say rake/broom is shown as one whatever its kind. No raking or sweeping motion yet: the tool is only in the hand. The gifts themselves are NOT placed: the one-time task was blocked by auto mode (scheduled task write).
- Wishes: any status other than waiting now shows as closed; "let go" reads "no longer needed" (the slope wish w16; the slope exists: `SLOPE`, feature training-slope-1218).

## Dec 27: Token's painting grows with study; ink lines weighted by depth (BUILD 2026-12-27 a)
- Cam: "Token needs to be improving more as a better painter. Have him look up tutorials if need be."
- Findings: 85 sheets; practice skill SK was already about 0.9 and late sheets still looked like early ones; fire-tending and sheet-setting entries were being counted as paintings.
- paint.js (v13): `lessons()` = his `internet` diary entries about painting (LESSON, TOPIC); each sheet gets `p.les` / `p.topics` (lessons before it) and `MA = 1 - exp(-les/20)` (25 lessons now = 0.71, room to grow). With MA a sheet becomes a scene: graded sky (night: blue-black with the moon and stars kept as bare paper), ground, far trunks (topic `air`), deeper form shadows (topic `light`), dry-brush and grass ticks, a taped margin. Old sheets with no lessons are unchanged. Test: /home/claude/t_paint.py (grid of sheets from live data).
- The brain was NOT changed. For him to keep studying, the brain needs steering: a creator note from Cam, or a brain prompt line (not done: scheduled-task edits are blocked by auto mode).
- Ink lines: post uniform `lineDepth` (1; `#flatlines` = 0). Reach scales 2.1x near to 0.5x far by `dNear` (nearest depth within a few px), `de` divided by the same factor, far lines paler.

## Dec 27, 3 PM: the gap beside the creek; nearest ink line 15% lighter (BUILD 2026-12-27 c)
- Cam: dark lines across the floor, "a gap in the geo while moving around". Cause: the coarse floor (0.5 m grid, `Hc`) is sunk under the fine `CreekGround` strip, and the sinking began up to a cell outside the strip, leaving a trough with the strip's edge as a lip. Fix: `SKIRT = 0.85`: CreekGround has 5 more columns each side whose height eases from H to Hc; `Hm()` (feet and props) follows the same blend via `creekOut()`.
- Also: the line pass no longer draws fold lines where all four samples face nearly up (one continuous floor). Nearest line reach 2.1 -> 1.785.
- Checked by low-angle harness renders of the new build along the creek (t_ground.py); the old build would not load for a side-by-side that run. /home/claude/t_probe.py raycasts a grid and lists ground-like meshes and height steps.

## Dec 29: the leftover lid inside Gage's shorts legs (BUILD 2026-12-29 a)
- Cam: a jagged piece of geo inside the pant leg, "leftover from when I asked to remove the cap". Each shorts leg (`Leg_1` / `Leg001_1`, srcMat Pants) is two skins: the tube and a rolled hem ring. The old `openHem` took the bottom from the ring, so it cut only part of the tube's tilted lid: 11 faces stayed. `openHem` now splits the mesh into connected skins, and on the tall one drops every face lying flat across its mouth (within 12 mm of that skin's lowest point, normal along the leg). 309 -> 298 faces per leg; the ring is whole.
- Checked by counting flat faces in the hem band in the harness (/home/claude/t_hem3.py): 11 -> 0 on both legs.

## Dec 29 evening: the hill runs are shown; a finished wing; Token's eye lip; lantern rope shadows (BUILD 2026-12-29 b)
- Cam, on the Dec 27 narration: the run scenes "should show the visual of the descriptions"; the wing at camp "still looks half finished"; cut to Gage "from Token's point of view" when Token's beat says he watches.
- **One finished wing** (`gageWing()`): spar, ribs, pale cover, keel, upright, shoulder cords. `wingTick(ik)` (called from `motionPose` for Gage) puts it on two braced posts at camp (`gageWingOnStand`, the old WingStand meshes are hidden but kept for `wingTarget()` and footprints) or on him when `tok.motion === 'hillrun'`. Shown finished when the `wings` project's `look.cover >= 0.95` (so earlier days replay with the finished wing too: not dated). `#oldwing` = the old stand.
- **`hillrun` motion**: set in `tickWorld` when the item's doing matches `HILLRUN_RE` and mentions wing/slope/hill. `hillRun(it, T)` drives him along `RUN_A`..`RUN_B` (the lane on the slope's west face): wait, run (speed profile, `k` = how light his heels are), a breath at the foot, walk back up, turn. `tok.run = {on, v, k, st}`; `walkPose` reads it (stride, cadence at true speed, lift, lean, both hands up on the spar by IK). Which run: the diary entry titled "Run one/two/..." for the moment (a narrated or replayed moment uses `RP.entry.at`, because the replay plays the whole item from its start). If that entry says the clog slid off / he stumbled: `st` rolls the wing until the right tip touches, `ClogR` is hidden and a copy lies in the grass until he walks back past it. `#norun` = stand still as before.
- **Camera** (`runShot`, first thing in `pickShot`): `run-lead` (goes down the hill ahead of him), `run-foot`, `run-side`; kept for 13 s so it does not cut each time he starts or stops. When Token's story is on and his doing says he is watching: 2.7 s on Token, then `run-watch`, a camera on his line of sight with all five points of the lane in view.
- **Token's eye**: the Dec 26 change (lip out of the line pass) exposed the socket's stepped seam to the line pass. The lip is now on layer 6 and drawn into the normal pass with `HAIR_N` (as part of one smooth head), via `HAIR_OCC` entries that may carry a `layer`. `#rimout` = Dec 26 behavior. Not reproduced in the rig beforehand; four side views render clean after.
- **Lantern**: the rope net no longer casts shadows (`o.material !== rope`); wood parts still do.
- Checked in the harness with the live world: /home/claude/t_wing1.py (beats 21:17, 21:24:30, Token 21:25), t_clog.py, t_eye.py, t_lan.py. Not seen on a real device.
- Not done: the wing being carried between camp and the slope shows on his shoulders but there is no untying/lashing action at the posts; replays of days before the cover was finished show the finished wing.

## Dec 30 evening: the eye crust (real cause), the pen that looked like an arm, dusk in narration, lantern glow, hands shots (BUILD 2026-12-30 a)
- **Eye crust** (Cam, two close-ups): NOT the line pass (Dec 29 theory) and not a rough lip (measured smooth to 0.2 mm). Each eye's lip (`EyeRim`, the SOFT rim from `build()`) slopes 0.36 of the eye's radius outward; the eyes are close, so the two slopes crossed each other on the nose bridge at a flat angle (each reached 2.1 cm past x=0): a ragged crossing line. `W3(th)` now limits the slope's width per direction to the room before the midline, measured by `drape()` on the head, stopping 2.5 mm short. Check: /home/claude/t_eye5.py prints each eye's x range (now ends at +-0.0024). `#widelip` = before. The Dec 29 layer-6 / HAIR_OCC change is still in.
- **"Double arms"**: the birch pen (`mkPen`, xp key `pen`) was drawn at whittling size: forearm-thick, skin-colored, beside an open hand. Now scaled (0.78, 0.34, 0.34)*ps, tinted bark brown, set by its point (`tip`) with the shaft through `gripR`; `penHeld()` also counts `xp.pen`, so the hand closes.
- **Sky in narration** (`skyDate`): under narration the sky's base time is the beat's own `RP.entry.at` (a beat replays its whole item from the item's start, which can be hours earlier). A spoken hour ("at dusk") is stored as one absolute instant (`skyDate.abs`), recomputed when the phrase or the beat changes; it used to be an offset computed once and added to a clock that had since jumped. `lightClock` lets a shot under 450 ms old take a corrected hour. `window.__skyDbg()` reports it; /home/claude/t_sky.py. `#itemsky` = old base.
- **Lantern**: paper emissive `1.8*sqrt(k)` (was `1.35*k`), light output unchanged. `#orbdim` = before.
- **Hands shots**: `dirSubject` returns `handBusy`; `top` and `insert` need it; `room-insert` / `room-ots` need `handsOk` (busy or at desk, hands below head height, not on the step).
- Cam asked whether Gage's run and jump can be made more realistic and what access would help: answered (reference video, a Blender-authored cycle exported as GLB, or mocap); not started.

## Dec 30 night: Gage's run is a real run (BUILD 2026-12-30 b)
- Cam liked the hill runs and asked for a more realistic run and jump; said yes to pulling mocap from GitHub.
- Source: Bandai Namco Research Motiondataset-1 (CC BY-NC 4.0, credit in site/credits.txt and in the code comment). Workspace: /home/claude/mocap (bvh.py parser + FK, ex.py extracts one symmetric 32-sample stride per clip into run_cycles.json: foot fwd/up/side, hip rise, trunk lean, chest twist, hip roll, in leg lengths). `RUN_JOG` (run_normal_001) and `RUN_BOUND` (run_active_001) are embedded in index.html.
- `runPose(dt, t, ik, RN)` (called from `walkPose` when `tok.run.run`, i.e. the downhill run only; the walk back up is still the walk with hands on the spar). A literal retarget failed: his legs are so short that a leg-scaled stride is shorter than his clogs. So: the swing's shape is the capture's (blend jog -> bound by `RN.k`), the timing is ballistic: stride period 0.4 to 0.6 s, each foot down only as long as the leg can stay under him at his speed (`st`), then a gravity arc (`hop = g tf^2/8`, times 1.15 to 1.5). Planted foot moves back at exactly his speed. `tok.runBob` lifts the wing and hand targets with him.
- The foot-settle in `animateToken` (drops him onto his lowest foot every frame) is skipped during the run, or it cancels all airtime.
- Run is a little slower (TR 3.5 -> 4.0 s). `#oldrun` = the fast walk. `window.__runFreeze = {q, u}` holds him at a point of the run and of the stride; /home/claude/t_run.py photographs 8 stride poses with it.
- Checked as frozen poses and as the narrated beats (t_wing1.py); the harness is too slow to judge the motion at speed. Not seen on a device.
- Not done: foot pitch (toe-off / heel strike), cloth flex in the wing, a distinct take-off jump at the steepest point.

## Dec 30, late: six notes from Cam (BUILD 2026-12-30 c)
- **Token flickering** in the hand-over beat: `standOff()` (watched one steps back to 2.2 m when within 1.5 m of the other and the entries don't say they are together) re-decided every frame and his own spot sat at its edge. Now sticky per pair of entries (`tok.soKey`, release at 2.7 m), and `TOGETHER` also matches "show/hands/to Token|Gage". Check: /home/claude/t_flick.py logs both characters' x, z, yaw at 60 ms.
- **Camera against a surface**: new guard in the director's 0.3 s check: 5 rays through the frame against all solid meshes (not the characters), 4 hits within 1 m = cut (`DIR.why = 'wall'`, `DIR.wallN` counts). The older "blocked" cut is quicker too (0.8 s, every 3.5 s). `#nowall` off. Not reproduced: Cam's blank frame could not be re-created in the rig, so this is verified only for no false alarms (t_wall.py), not for catching the case.
- **Token's arms**: the forearm flares 1 cm -> 3-4 cm; the upper-arm sleeve ran 10.8 cm down it and narrowed. Sleeve now `down:0.045`, end radius 0.0185. `#longsleeve` = before.
- **Lantern paper**: the post pass caps everything at paper white and its night grade flattens amber, so the globe could never beat lit leaves. New post term (`orbS` = screen xy, radius, lit; `orbZ` = view depth, radius; set before each post render): radial hot core, above paper white, net kept dark, halo. `#orbflat` off.
- **Light pool clipped**: `ORB.pool` was a flat 3.4 m disc; it is now a ring mesh draped on `G()` whenever the lantern moves.
- **Low key (Tarantino / Robert Richardson)**: researched (hot hard top light, strong rim, crushed shadows, table bounce). `lowKey` post uniform = night x max(room, 0.34): non-warm areas x0.42 and a contrast curve. In the room at night: `TOPL` spot above and a little behind Token (9.5), `TOPB` bounce (0.5), hemi x0.07, `MOON_DOOR` x0.26, hanging lantern wash cut. Asleep: half strength, no top light. `#hikey` = before. Daytime is untouched.
