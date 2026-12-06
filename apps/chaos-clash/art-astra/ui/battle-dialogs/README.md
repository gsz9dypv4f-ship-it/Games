# Bright Toy Enamel · Battle dialogs and utility overlays

Art-only studies at 390 × 845. These borrow the approved Bright Toy Enamel home and Sunny Park battle HUD plates, with cream panel interiors, saturated intent colors, thick navy enamel edges, bright lips and readable dark text. The invite appears as a nonblocking popup. The quick emotes and options popovers preserve arena visibility; connection and leave states use a deliberate scrim. The reopened states do not introduce an in-battle pause or an automatic network lobby.

## States and source parity

| Art states | Existing behavior represented |
|---|---|
| Incoming 1v1 / 2v2 battle invite | Pop-up notification with Not now and Join. 2v2 clarifies teammate role. |
| 1v1 friend room waiting | Share invite, wait for friend, or Cancel. It is a room, not public matchmaking. |
| 2v2 host, guest, friend invite picker | Room code, teams, bot fill, host Start, guest wait, and teammate/opponent invite choices. |
| Self and peer reconnect | Existing automatic wait overlays, no new retry or cancel buttons. The peer countdown is the existing 1v1 presentation. |
| Standard and 2v2 emote tray | Four equipped emotes; 2v2 additionally shows the four real team pings. |
| Match gear and leave confirmation | Sound and Leave match. Leave counts as a loss. The enamel alert is a visual proposal for the current browser confirmation, not a claim that custom HTML already exists. |

- **Closed plates:** the approved non-modal home and battle references are resized to the same 390×845 frame. Both are reused as backgrounds in the editable overlay sources.
- **Editable sources:** each SVG in sources/ opens with the relative image in mockups/ and a separately grouped overlay. Keep the directory structure intact. assets/ contains modular textless skins and hand-drawn glyphs. No strings are rasterized into the component assets.
- **Comparisons:** before/ contains true 390×845 screenshots of the current app UI, captured locally with fictional account/connection fixtures. The proposed views are editable mockups, not runtime screenshots. No live invites, external network rooms or accounts were used. The guest waiting and redesigned leave confirmation are source-based and are not presented as captured native states.
- **Handoff:** full-sized mockups use action targets at least 44 px high. Use wrapping/elastic layout for variable names; keep action copy visible even if icons are off. Maintain existing focus/notification semantics: reconnect and guest-wait are status feedback, room and leave dialogs should manage focus, an invite should not intercept play outside its shell. Text and icons are both used where color indicates a team or intent.
