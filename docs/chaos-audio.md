# Chaos Clash original audio

All currently packed effects and music are original to this project. The source is deterministic: filtered seeded noise, additive / modulated oscillators, authored rhythm and note values, and per-card instrument, body, motion and pitch profiles. No recordings, sample packs, AI voice material, or externally licensed files are used. See [audio credits and licences](chaos-audio-credits.md). The original menu melody carries through the battle score, where the kit, syncopation, bassline and counterpoint build from standard → Double Elixir → Overtime.

## Playback and mix

- 338 separate one-shots: five actions × 60 profiles (the 45 current regular cards, 8 selected expansion string IDs and all 7 summon variants), plus 38 UI/gameplay cues. All five chest tiers have distinct lid cues; card/currency rewards and rarity stings have their own sounds.
- Spell cast and impact use different cue windows when the simulation emits both events. Instant and persistent effects play on their existing cast event. Active and known passive abilities play from existing events; no combat rule or spell timing changed simply to add sound.
- FX sprite is mono, 32 kHz, about 1.31 MB MP3 with silent clip separators. Four stereo score files total about 0.54 MB (plus a small cue manifest). Prewarm downloads compressed audio only. Decoding runs through the existing Web Audio unlock; selection, settings and combat remain usable if audio packets are unavailable.
- SFX premaster is broadly −22.2 dBFS RMS, −4.5 dBFS max sample, with quiet hit/UI cues and bigger short accents. Score runs −22.5 to −21.6 dBFS RMS. The bus adds conservative gain, hard concurrency bounds, same-card/action retrigger limits, a shared hit cadence, brief sidechain-style priority ducking and a gentle output compressor. UI and defeats cannot be starved by routine hits.
- Loop lengths: 19.2 s menu at 100 BPM; 16 s normal/double/overtime at 120 BPM. The three battle cues phase-lock during short crossfades and have no global playback-speed shift. The lobby/board fade and score volume control are separate.
- MP3 keeps the same deployed format support. [The original AudioEngine browser probe](audio-web-audio-proof.json) records native decoding, sample offsets and crossfades. [The built game on a 390×845 Medium Chromium emulation](audio-medium-game-proof.json) loaded all six audio files, played Menu and Battle, sounded a Laser Drone deploy and Plasma Bomb cast, and moved through real Double Elixir and Overtime with all four loops. The probe uses local Classic models to fit the cloud renderer, not a physical iPhone.

## Regenerate

Python plus NumPy/SciPy and FFmpeg/libmp3lame. From repository root:

```sh
python tools/audio/render-chaos-audio.py .
```

The tool reports sample peak, RMS, duration and bytes. Files live in `apps/chaos-clash/public/audio`.
