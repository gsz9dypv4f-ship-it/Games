# Magic · Spiral Star

A clear five-point fantasy focal star with glossy fuchsia/violet orbiting bands and one cyan ribbon. A large warm-white glint and soft orchid field build into a separated expanding pink ring, then relax to a small star. The silhouette stays distinct from the angular electric bolt and does not represent a selected or damaging area.

- 12 row-major frames, 4 × 3. High 512×384 / 128 px cells; low 256×192 / 64 px cells. Straight-alpha sRGB with fully transparent 6 px / 3 px gutters. Center anchor (0.5, 0.5). Original 15 nominal fps, 800 ms cycle and preview loop metadata retained; do not change in-game timing.
- Frame 2 (zero-indexed) is the static flash sprite. Frame 5 shows the larger shock ring; frame 9 shows settle. Day/night comparison holds each of the four phases at 104 CSS px. Small fallback sample is drawn at actual 24 px.
- Typical in-game art target 60–88 CSS px, major presentation 104–124 px, only 24–40 px for restrained fallback. One normal source-over draw has the local glow baked into it; no additive pass or global lighting is necessary. Keep contours strong on daylight scenes and avoid repeating a large bright flash outside the current local event.
- Existing event placement and game authority are unchanged. No game code, new light source, extra ability behavior or range indicator is included.
