# Battle Moments

The presentation follows accepted simulation events, not speculative button clicks. It changes neither match rules and replays nor trophy calculation or server verification.

- **Crown / king towers:** The original world rubble, dust cloud, debris and tower fall are reused. A short camera punch, a faction-coloured enamel plate and a score crown flying toward the proper counter make the score legible. A king fall briefly takes precedence over other calls.
- **Battle phases and UNSTOPPABLE:** Double Elixir and Overtime have distinct colour/shape labels. An accepted UNSTOPPABLE upgrade gets one plaque and original audio-bank fanfare, whether direct, automatic or lockstep. The overlay never steals gameplay input.
- **Results:** The in-battle outcome can be skipped immediately; it does not change when gameplay ends. The results card keeps the authoritative crown total and trophy delta. Wins get a brief visual celebration. Trophy numbers animate visually but the final delta is exposed to assistive technology from the start. Online trophy animation only starts once an awarded delta has arrived; repeated server redraws do not replay it. Friendly 2v2 still has no trophy change.
- **Reduced motion:** No added camera shake, flying crown, or confetti; matching static text and final reward values remain. No fullscreen flash was added.

[Before and after, at 390×845 Medium](native-medium-before-after.jpg) · [Native capture receipt](native-medium-receipt.json)

The deterministic capture uses the production Match, HUD, result screen, renderer, Sunny Park bake and FX at the normal battle camera. Supported event payloads, score states and server-confirmation redraws are injected into a private local fixture so the run is repeatable. It is not full app boot, online network play, a physical iPhone, or a performance benchmark.
