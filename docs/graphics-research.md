# Chaos Clash: Graphics Research and Overhaul Plan

Date: 2 Dec 2026. three.js version checked locally: **r187** (`/home/user/Games/node_modules/three`). API names marked **[verified r187]** were confirmed in that install. Names marked **[unverified]** are from docs, forum posts or memory and should be checked before use.

## 1. Summary

The game already has most of the right building blocks: toon ramp, hull outlines, rim light, instancing, LODs and adaptive quality. The overhaul needs **better art direction, baked lighting, and tighter budgets** more than it needs new GPU features. Supercell-style polish comes from four things: clean shapes, a small, saturated palette, soft "baked" light that looks the same every frame, and very clear team colour. None of these is expensive.

Main conclusions:

1. **Treat WebGL2 as the main target on iPhone.** WebGPU in Safari 26.0–26.3 had a canvas-flicker bug that was fixed in 26.4. WebGPURenderer also adds CPU cost on both backends. Every effect must run on the WebGL2 backend. Compute shaders are optional extras only.
2. **Bake as much lighting as you can.** Bake AO and soft light into vertex colours and the canvas ground texture. Add blob or contact shadows under units. Fit one PCF sun shadow map tightly to the arena. Skip SSAO/GTAO on mobile.
3. **Keep the post stack to one pass.** Fold tone mapping, the LUT grade and the vignette into the single output pass. Bloom stays High-only, at half resolution, through the MRT path the game already has.
4. **Team readability is a rendering feature.** Use team-tinted outlines or rim light, team-coloured ground rings, and a fixed bright palette for each team. Keep the camera tilted at about 45–55°.
5. **Set budgets per tier**, using the per-level tables in sections 4 and 5. Target 60 fps with real headroom: about 10–11 ms of GPU time on High. Under heat, the iPhone should drop a tier rather than stutter.

## 2. Findings per topic

### 2.1 WebGPURenderer, TSL and WebGL2 fallback parity

- **Backends.** `WebGPURenderer` uses WebGPU when an adapter exists and otherwise uses its WebGL2 backend (`forceWebGL: true` forces it). The game's `packages/engine/src/renderer.ts` already does this. Source: [three.js manual: WebGPURenderer](https://threejs.org/manual/en/webgpurenderer.html).
- **Safari WebGPU.** Safari 26 ships WebGPU on iOS ([web.dev](https://web.dev/blog/webgpu-supported-major-browsers)). [WebKit bug 301627](https://bugs.webkit.org/show_bug.cgi?id=301627) reported the whole canvas disappearing for some frames on iOS 26.0.1–26.3, while the same game ran correctly on WebGL. It was fixed in Safari 26.4 (confirmed March 2026). **Recommendation:** use WebGPU on iOS only when Safari is 26.4 or newer, and keep the backend switch available in settings.
- **CPU overhead.** A forum benchmark on r183 measured `WebGPURenderer` at about 2× the CPU time of `WebGLRenderer` per `render()` on a many-mesh scene. The cost was the same on both backends, and first frames were 5–10× slower ([forum](https://discourse.threejs.org/t/webgpurenderer-2x-slower-cpu-and-5-10x-slower-first-frame-than-webglrenderer-on-many-mesh-scenes-r183-same-on-both-backends/91904)). This means **object count matters more than triangle count**. Keep warming shaders up front with `compileAsync`; the game's `warmUp()` already does this.
- **Compute.** The WebGL2 backend runs compute nodes through transform feedback (see `WebGLBackend.compute()` in r187). That covers simple particle updates, but not storage textures, atomics or workgroup memory. A forum answer says to avoid compute if you need the fallback ([forum](https://discourse.threejs.org/t/some-threejs-webgpu-examples-run-fine-on-firefox-but-others-dont/77110/2)). **Use vertex-shader-driven particles (age computed from `time`) so both backends behave the same.**
- **MRT** works on both backends; the game's bloom already uses `mrt({ bloomIntensity })`. Each extra MRT attachment adds bandwidth, and with 4× MSAA it is multisampled too. Keep it to one extra target.
- **Post-processing class.** `PostProcessing` was renamed `RenderPipeline` in r183, and the old name now prints a deprecation warning **[verified r187]**. The game already uses `RenderPipeline`.
- **TSL exports [verified r187 via `three/tsl`]:** `pass`, `mrt`, `output`, `emissive`, `renderOutput`, `convertToTexture`, `velocity`, `screenUV`, `viewportDepthTexture`, `viewportSharedTexture`, `linearDepth`, `viewportLinearDepth`, `instancedArray`, `storage`, `instanceIndex`, `toonOutlinePass`, `texture3D`, `triNoise3D`, `mx_noise_float`, `hash`, `time`, `fog`, `rangeFogFactor`. **Not exported:** `sprite`.
- **Addon display nodes [verified r187, `three/addons/tsl/display/*.js`]:** `bloom` (BloomNode, `setResolutionScale`, default 0.5), `fxaa`, `smaa`, `traa`, `taau`, `fsr1`, `lut3D(node, lutTex, size, intensity)`, `ao` (GTAONode, has `resolutionScale`), `ssao`, `outline` (OutlineNode, selection outline), `sobel`, `dof`, `denoise`, `gaussianBlur`, `hashBlur`. **There is no `vignette` node.** The CRT.js helper has one, but the game's own `screenUV` vignette is simpler. LUT loaders: `LUTCubeLoader`, `LUT3dlLoader`, `LUTImageLoader`.
- **New lighting addons in r187:** `examples/jsm/lighting/LightProbeGrid.js`, `LightMapper.js` (progressive GPU lightmap baking into `uv1`) and `ClusteredLighting.js`. These are **recent and unproven on mobile [unverified for production]**. Treat them as offline/editor tools, not runtime features.

### 2.2 Supercell / Clash Royale art style

Supercell has published little about its rendering. The useful evidence is about art direction:

- **Clash style "comes from the way the characters are modelled and textured."** Albedo uses only a couple of colour variations with simple gradients, roughness is pushed rougher than real materials, gradients lead the eye to the face, and the team "breaks PBR in many ways." Props are boxy and chunky. Source: [Adobe: Supercell Helsinki stylised content](https://www.adobe.com/products/substance3d/magazine/supercell-helsinki-creating-stylized-content-for-clash-of-clans-and-clash-royale.html).
- **Cute is a readability tool.** Clash Mini's art lead describes cuteness as a way to "communicate the gameplay to players" ([Pocket Gamer](https://www.pocketgamer.com/clash-mini/interview-fan-fang-vlad-perge)). On Clash Quest, the team said clear, simple characters are easier to read on a small grid ([PocketGamer.biz](https://www.pocketgamer.biz/interview/78151/making-of-clash-quest/)). Brawl Stars character talks stress silhouette and instant read ([GDC Vault](https://gdcvault.com/browse/gdc-19/play/1025751)).
- **Comparable game:** Warcraft Rumble, also played from a top-down mobile camera, prioritised silhouettes, avoided "a lot of material breakups", and used toy-like miniatures. It also found that making the whole world plastic looked dull, so it kept the environment's materials different from the units' ([PocketGamer.biz](https://www.pocketgamer.biz/translating-the-warcraft-aesthetic-to-mobile-arclight-rumble/)).
- **Observed Clash Royale conventions** (from playing it, not from a Supercell source): a fixed tilted perspective camera; big heads and hands, so roughly 2–3 heads tall; red vs blue team identity on towers, health bars and unit trims; desaturated, mid-value grass and stone ground so saturated units pop; soft dark blob shadows under every unit; warm key light with cool shadows; bright VFX with chunky, short-lived shapes.

**What this means for Chaos Clash:** make value contrast the rule, with a mid-value ground and units that are lighter or darker and more saturated. Limit each unit to 3–4 colour areas and one gradient. Give each team a strong signal that never changes.

### 2.3 Shading: toon vs stylised PBR, ramps, rim, vertex colour

- Supercell's own look is stylised PBR with simplified albedo plus hand-tuned lighting, not hard cel shading. The game's 3-step ramp with **soft transitions** is a good middle ground. Use a **ramp texture or gradient lookup of N·L** instead of hard steps, with a warm lit tone and a cool, slightly saturated shadow tone (hue shift, not just darker). That gives the painted look without textures.
- **Rim light:** apply it on the side away from the sun and tint it with the team colour at about 20–35%. That is a cheap and strong team cue in crowds.
- **Vertex-colour tricks for procedural models:** bake a **vertical gradient** (darker feet, lighter head) and **cavity AO** into vertex colours at build time. Paint a slight colour shift at the top (sky bounce). This costs nothing at runtime and gives most of the "hand-painted" feel.
- **Scanned GLBs** are the risk. Photo-scanned albedo carries real-world lighting and noise ("material breakups"). Flatten them with saturation and contrast in the shader and posterise the albedo slightly, or re-texture the hero units.

### 2.4 Lighting: baked, probes, AO, shadows

- **Baked lighting.** The arena is static and comes from a canvas texture, so bake AO, contact darkening around props and towers, and soft sun shading straight into the canvas. Bake props into vertex colours. r187's `LightMapper` can bake into `uv1` lightmaps, but it is new; do it offline if at all.
- **Ambient/environment.** Use a `HemisphereLight` (sky warm-blue, ground warm-brown) or a tiny PMREM environment for stylised-PBR scans. Avoid realtime light probes.
- **AO.** GTAO (`ao` node) needs depth plus normals. That means an extra MRT normal target, a full-screen sample pass and a denoise pass. It is too expensive for iPhone and adds little to a scene where AO is already baked. **Skip it on all tiers.** It could be a Chromebook "Ultra" option later.
- **Contact shadows.** Put a **blob shadow decal** under every unit, as an instanced quad with a radial-gradient texture and one draw call per team or for all units. That is the Clash look and it works on every tier. On High, combine it with real shadows.
- **Shadow maps.** Cascades (`CSMShadowNode` exists in `examples/jsm/csm/`) are unnecessary: the camera is fixed and sees the whole arena. **Fit one orthographic shadow camera tightly to the visible arena**, with PCF and a 1024–2048 map. Only units and tall props cast; the ground receives. Shadow updates can be cut by caching static casters into a separate map **[unverified approach in WebGPURenderer; test]**.

### 2.5 Post-processing

- **Tone mapping.** For bright toon colour, **`NeutralToneMapping` (Khronos PBR Neutral)** keeps hue and saturation close to authored values. ACES shifts hues and darkens mids; AgX desaturates bright colours, which suits realism, not Clash. All are constants in r187 **[verified]**. Alternatively, author colours directly in display space and use `NoToneMapping`, as the engine does now. Either way, put the grade in a LUT.
- **Colour grading.** `lut3D(color, texture3D(lut), size, intensity)` with a 16³ or 32³ LUT from `LUTCubeLoader` costs one texture fetch. It replaces the hand-coded saturation, contrast and warmth grade and lets an artist grade in any photo tool. Per the manual, apply it inside the output pass with `renderOutput()` and auto output transform disabled ([manual: WebGPU post-processing](https://threejs.org/manual/en/webgpu-postprocessing.html)).
- **Bloom.** Keep the selective MRT bloom on High. Use `bloomNode.setResolutionScale(0.5)` or lower, a modest radius and a high threshold, so only VFX and glow parts bloom. Never bloom the whole frame: that blurs readability.
- **Anti-aliasing.** Apple GPUs use tile-based rendering, so **4× MSAA is the cheapest good AA on iPhone** when it resolves on-tile. Keep it on the scene pass. FXAA (`fxaa`) is the fallback for weak Chromebooks if MSAA plus MRT costs too much. SMAA costs 3 passes, and TRAA needs velocity buffers and ghosts on small fast units, so skip both.
- **Outlines.** Keep inverted-hull outlines: they are per-object, cost no extra pass, and can be **team-coloured** per instance. A post-process edge detect (`sobel`/`outline`) needs depth and normal buffers and full-screen work, so avoid it. `toonOutlinePass` re-renders the scene, so avoid that too. On Low, keep hulls on units and towers only and drop them from props.
- **Depth of field.** It does not help readability in a gameplay view. Use it only in menus or the card-reveal diorama.

### 2.6 Water, foliage and animated scenery

- **Stylised water (river lanes):** use an unlit or toon `NodeMaterial` with a two-tone depth gradient baked as a UV or vertex gradient across the river. Add scrolling noise caustic bands (`mx_noise_float` or a tiling texture) and **foam from a baked distance-to-shore mask** in the ground or river texture. Animate it with `time`. Do **not** read `viewportDepthTexture` for intersection foam on Low/Medium: it forces a depth copy. A flat river has fixed shores, so a baked mask looks the same for free. References: [three.js depth-texture water thread](https://discourse.threejs.org/t/how-to-effectively-use-depthtexture-for-water-toon-shader/49773), [toon water tutorial](https://code.tutsplus.com/creating-toon-water-for-the-web-part-1--cms-30447t). Skip refraction (`viewportSharedTexture`); fake it with a UV wobble on the riverbed texture if needed.
- **Grass and foliage:** use instanced or batched clumps with vertex-shader wind: `positionLocal.x += sin(time*f + worldPos.x*k) * height²`, with sway weighted by height or vertex colour. Keep grass short and sparse near lanes so it never covers units.
- **Animated scenery:** flags, banners, spinning windmills and bobbing lanterns should all move in vertex shaders on the GPU, with no CPU matrix updates. Freeze them on Low.

### 2.7 VFX, hit-stop and camera shake

- **Particles.** One `InstancedMesh` (or `instancedArray` buffer) per blend mode, with spawn time, velocity and seed stored per instance. Compute position from age in the vertex shader (stateless particles), so both backends behave the same. Use flipbooks from a single **VFX atlas** (2048², KTX2), with additive and alpha pools only.
- **Readable VFX:** use chunky shapes, team-tinted spell circles, short lifetimes (0.2–0.6 s) and strong first frames. Every hit gets a **white flash** (lerp to white in the unit shader through a per-instance uniform or attribute, for 2–3 frames) plus a small squash-scale pop.
- **Trails:** use ribbon meshes from a pooled ring buffer for projectiles, or fake them with stretched billboards aligned to velocity, which is cheaper.
- **Distortion** (heat or shockwave) needs a screen copy, so High only, and only for big spells.
- **Hit-stop:** freeze presentation time (not the simulation) for 40–80 ms on heavy hits. The game has a deterministic sim and replays, so keep hit-stop purely visual.
- **Camera shake:** apply a small, damped, trauma-based offset (Perlin noise, not random jitter) to the camera position only, and cap it on Low or with a reduced-motion setting.

### 2.8 Mobile web performance

- **Draw calls are the main limit** on mobile WebGL. MDN advises batching ([MDN WebGL best practices](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices)). One case study cut draw calls from 387 to 42 and went from about 10 to about 30 fps on mobile ([summary in forum](https://discourse.threejs.org/t/problems-with-performance-on-mobile-devices/23734)). Safari has extra per-call overhead.
- **Instancing and batching.** `InstancedMesh` covers units of the same type. `BatchedMesh` **[verified class exists in r187]** suits the many unique static props: one draw call per material and per-object visibility. Merge static props per material at load time as the simpler option.
- **Textures.** Use KTX2/Basis with `KTX2Loader.detectSupport(renderer)` after `await renderer.init()`. iOS Safari supports ASTC (caniuse). Use UASTC for UI/VFX alpha and ETC1S for big ground textures. There were older Safari bugs with Basis alpha on PVRTC devices ([forum](https://discourse.threejs.org/t/basis-textures-with-alpha-appearing-fully-black-and-white-on-some-ipads-and-older-mobile-devices-when-rgb-pvrtc-4bppv1-format-is-used/22575)). Use a palette texture (one 256×1 or 64×64 swatch atlas) for procedural models, so team swaps are UV or uniform changes.
- **Memory.** iOS Safari kills tabs that use too much memory ([Apple forum](https://developer.apple.com/forums/thread/741624)). Keep GPU textures well under 128 MB. Avoid `powerPreference: 'high-performance'` on iOS: one WebKit report saw slowdowns with skinned meshes ([WebKit 230749](https://bugs.webkit.org/show_bug.cgi?id=230749)).
- **Thermals.** iPhones throttle after a few minutes of sustained load, and a 3-minute match is exactly that length. Design for **sustained** performance: aim for about 60% GPU use at the start of a match, cap at 60 fps on 120 Hz ProMotion screens, and lower resolution before removing features. The current adaptive steps (bloom → pixel ratio → shadows) are right. Add slow upward recovery (already present) and a **per-device memory of the last stable tier** in `localStorage`.

## 3. Chosen techniques and why

| Technique | Why |
|---|---|
| Soft-ramp toon + hue-shifted shadows + baked vertex AO and gradient | Painted Supercell look, zero runtime cost |
| Team-tinted outline/rim + team ground ring + fixed team palette | Readability in 36-unit crowds is the top priority |
| Baked arena lighting + blob shadows on all tiers | Looks better than realtime AO and costs almost nothing |
| One fitted PCF sun shadow map (Medium/High) | Grounds units; cascades unnecessary with a fixed camera |
| Single output pass: Neutral tone map + `lut3D` + vignette | Artist-controlled grade for one texture fetch |
| Selective MRT bloom at half resolution (High) | Already built; keep it limited to VFX and glow parts |
| 4× MSAA on scene pass; FXAA only as a fallback | Apple TBDR makes MSAA cheap; avoids post-AA passes |
| Stateless instanced particles from one KTX2 atlas | Identical on both backends, few draw calls |
| Baked-mask stylised water, vertex-shader wind | No depth or scene copies needed |
| `BatchedMesh` or merging for static props | Cuts the CPU cost per object, which WebGPURenderer magnifies |
| Rejected: SSAO/GTAO, SMAA/TRAA, post edge outlines, refraction, CSM, DOF in battle | Cost too high on iPhone, or no gain in readability |

## 4. Per-quality-level plan

Default to **Medium** on iPhones, **High** on recent iPhones (Pro, 15 or newer) after a 5 s benchmark, and **Low** on Chromebooks with weak Intel or ARM GPUs until measured.

**Low**
- WebGL2 backend. Render directly with `renderer.toneMapping = NeutralToneMapping` (or None) and no `RenderPipeline`. Bake the grade into materials or use a vertex-colour tint. MSAA 4× via `antialias: true`.
- Pixel ratio 1.0–1.25, dynamic down to 0.85.
- No shadow map: blob shadows plus baked ground AO only.
- Hull outlines on units and towers only. Rim light on. Low LODs. No grass wind, no flags.
- Particles: max 300 alive, additive and alpha pools only, no distortion.

**Medium**
- WebGL2, or WebGPU on Safari 26.4 or newer. `RenderPipeline` with a single scene pass plus an output node: Neutral tone mapping, `lut3D` grade and vignette. No bloom, but use emissive colours above 1 with tone mapping so glows still read.
- Pixel ratio 1.5, dynamic down to 1.0.
- Fitted PCF sun shadow at 1024, units and towers cast. Blob shadows kept.
- Hull outlines on all, team rim, LOD switch by screen size. Grass wind, water animation.
- Particles: max 600, flipbooks, velocity-stretched trails.

**High**
- Medium, plus MRT selective bloom (half resolution, about 5 mips), 2048 PCF soft shadow, high LODs for the closest/hero units, distortion on big spells only, screen flash and hit-stop on heavy impacts.
- Pixel ratio up to 2.0 (2.0 on iPhone), dynamic down to 1.25.
- Particles: max 1000.
- Optional Chromebook-only extra: FXAA instead of MSAA if the MRT-plus-MSAA bandwidth measures too high.

Adaptive order inside a tier: lower pixel ratio, then bloom off, then shadow size down, then shadows off. At the bottom of a tier, drop to the tier below and save the result per device.

## 5. Performance budget

Scene: busy battle, 36 troops, 4–6 towers, about 40 props, 2–4 active spells, iPhone-size screen (about 1179×2556 physical pixels). Frame-time targets are **GPU time measured after 3 minutes of play**, to include thermal throttling. CPU (sim plus scene update plus `render()` submission) must stay under 6 ms on all tiers.

| Budget | Low | Medium | High |
|---|---|---|---|
| Target fps | 60 (30 floor) | 60 | 60 |
| GPU frame time | ≤ 8 ms | ≤ 10 ms | ≤ 11 ms |
| Draw calls (incl. shadow + hull passes) | ≤ 70 | ≤ 110 | ≤ 150 |
| Visible triangles (incl. hulls) | ≤ 150k | ≤ 300k | ≤ 450k |
| Shadow-pass triangles | 0 | ≤ 120k | ≤ 200k |
| GPU texture memory | ≤ 40 MB | ≤ 64 MB | ≤ 96 MB |
| Render targets | backbuffer only | scene RT (MSAA) | scene RT + 1 MRT + bloom mips |
| Full-screen post passes | 0 | 1 (output) | 1 output + bloom chain (~10 small passes at half res and below) |
| Internal resolution (pixel ratio) | 1.0–1.25 | 1.0–1.5 | 1.25–2.0 |
| Live particles | 300 | 600 | 1000 |
| Shadow map | none | 1024 | 2048 |

Draw-call arithmetic for High: units (instanced per type, about 8 types × 2 for hull) = 16, towers about 12, merged or batched props about 15, ground + river + grass = 4, blob shadows 1, particles about 4, shadow pass about 30, UI in 3D (health bars instanced) 2. That is about 85, which leaves headroom. **Measure with the renderer's `info.render.drawCalls`** and Safari's Web Inspector timelines on a real iPhone (12–13 era as the floor, 15 Pro as the top).

## 6. Risks

- **WebGPU on iOS:** the flicker bug before 26.4 shows the WebGPU path can break. Keep WebGL2 as the default on iOS until telemetry proves WebGPU is stable, and keep the in-game backend toggle.
- **WebGPURenderer CPU overhead and first-frame compile spikes:** too many separate objects will exceed CPU time before GPU time. Batch aggressively and keep the `compileAsync` warm-up, including for VFX materials and every LOD.
- **API churn:** `PostProcessing` became `RenderPipeline` in r183, and addon nodes and the new `LightMapper`/`LightProbeGrid` can change between releases. Pin the three.js version and re-check names on each upgrade.
- **MSAA + MRT bandwidth:** multisampled MRT doubles colour bandwidth on High. If it costs more than about 1.5 ms, write the bloom mask to the alpha channel instead, or drop to FXAA.
- **Thermal throttling** can halve GPU clocks in long sessions. Budgets above assume this; test 3 consecutive matches, not one.
- **Scanned models** may clash with the painted style and break the shared look. Budget time to flatten or repaint them.
- **Readability regressions:** bloom, VFX density and grass can hide units. Add a "readability check" screenshot test of a 36-unit battle at phone size, in greyscale, to every art change.
- **Memory kills on iOS:** large canvas textures and uncompressed GLB textures add up quickly. Convert everything to KTX2 and track `renderer.info.memory`.
- **Unverified items:** caching static shadow casters in WebGPURenderer; `LightMapper` stability; exact MSAA cost on Chromebook GPUs. Prototype each before committing.
