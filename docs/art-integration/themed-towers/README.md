# Themed towers | 390 × 845 Medium review

Each sheet places the approved #90 art reference alongside two actual local Match renderer captures with the shipped HUD and 22° battle camera. The intact capture shows all six theme-specific models. In the damage fixture, actual tower HP and death state select untouched, chipped, major and rubble meshes through the renderer. No tower pixels were overlaid in post; only the sheet layout was assembled. The browser used the WebGPU renderer's WebGL2 fallback at the requested iPhone-sized viewport, not a physical phone.

| Arena | Approved source | Runtime proof |
| --- | --- | --- |
| Sunny Park | [Sunny tower art](../../../apps/chaos-clash/art-astra/towers/sunny-park/) | [Intact and damage](sunny-approved-to-runtime.jpg) |
| Neon Rooftop | [Neon tower art](../../../apps/chaos-clash/art-astra/towers/neon-rooftop/) | [Intact and damage](neon-approved-to-runtime.jpg) |
| Junkyard | [Junkyard tower art](../../../apps/chaos-clash/art-astra/towers/junkyard/) | [Intact and damage](junkyard-approved-to-runtime.jpg) |
| Alien World | [Alien tower art](../../../apps/chaos-clash/art-astra/towers/alien-world/) | [Intact and damage](alien-approved-to-runtime.jpg) |
| Lab | [Lab tower art](../../../apps/chaos-clash/art-astra/towers/lab/) | [Intact and damage](lab-approved-to-runtime.jpg) |

The other arena bakes are a separate renderer change, so accepted art lighting/backdrops may differ from the runtime panes shown here. Tower position, battle framing, gameplay radius and rules are unchanged. Medium uses low LOD; distinct paint bands, contact shading, readable silhouettes and the existing faction indicators separate the towers from the arena. These approved models do not use a second full-mesh outline shell on Medium; it would repeat the tower draw cost. Stock models and their existing outlines still display when a theme asset cannot load. Fine outline adjustments remain an art-review decision rather than a hidden extra render pass in this integration.

[Runtime assets and reproduction notes](../../themed-tower-integration.md).
