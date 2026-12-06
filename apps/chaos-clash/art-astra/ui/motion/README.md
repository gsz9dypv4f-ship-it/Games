# Reusable UI motion art

[Storyboards](three-motion-cues.jpg) · [Atlas timing, grids and rest frames](motion.json).

- Battle sheen: transparent highlight. Layer it above the gold button fill, clipped to the frame, and keep the original text and dark outline fully visible.
- Ready chest: same Gold Chest from the reward art, with a short bounce, a glow sparkle and a long quiet rest. Show a separate ready label or icon; never rely on movement alone.
- Loading spark: just an activity hint. It should never look like actual percentage progress.

The 4-column atlases and APNG previews start at frame 0. Play at the per-frame cadence, only on the active screen; prefer a single sweep when motion would distract. Keep rest frame 0 with Reduced Motion. No app code, layout, number badges or fonts baked into the animation.
