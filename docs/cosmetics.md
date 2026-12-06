# Earned cosmetics

No purchase, gameplay stat, replay, or network-message changes. Team colors stay on
the same armor panels; an arena-specific look is a trim/flag on the local team's
towers rather than replacing their red/blue identity. Choose the arena in Settings to
equip its looks. All-arenas selections remain a fallback for uncustomized arenas.
Card backs appear on the battle hand's hidden/empty card slots and are previewed
in Settings. The three profile badges appear on profile sheets; other players see the
relay-stored equipped badge. All eight reaction IDs retain their labels and are
available by default, with new enamel art and a static reduced-motion treatment.

## Reward sources

- Trophy Road: Kite Parade/Fountain Guard (Sunny), Arcade Ace/Pixel Blast (Neon),
  Derrick Crew/Scrap Rally (Junkyard), Crystal Crown/Spore Patrol (Alien World),
  Reactor Core/Cryostat (Lab), Starfield card back and Rising Rival badge.
- Chests: first eligible Gold Chest after 40 verified trophies unlocks Rally Stripe.
  First eligible Legendary or Chaos Chest after 1,000 verified trophies unlocks
  Reactor Seal. Each is deterministic and single-grant, not a chance roll.
- Achievements: claim Arena Ace at 400 verified trophies, and Chaos Champion
  at 2,000 verified trophies. No duplicate grants after later trophy losses.

## Authority and migration

New reward eligibility reads the verified tally on the relay. Equipment is a queued
progress operation, constrained by owned ID, cosmetic category and target arena.
The phone previews with the last confirmed tally; the server verifies and replaces
the canonical inventory and equipment on sync. Public profiles use stored
equipment, not client-supplied stats. The old save codec is additive and refuses
stale, wrong-category or wrong-arena selections. Existing server-owned legacy
skins are preserved. A migration payload is not proof of any cosmetic ownership:
local-only legacy cosmetic claims may be earned again from their verified milestones.
All previous Trophy Road indexes are unchanged. The new entries are appended
and displayed in order by value.

The frontend and the relay need the corresponding code to use the full system.
This branch is not a deployment.

[Eight emotes at 40 px on light and dark backgrounds](cosmetics-emotes-40px.png).

## Earnable reactions

- Yeti Cheer: claim its 90 verified trophy milestone on the Trophy Road.
- Overload: open an eligible Gold Chest at 180 verified trophies, or claim its achievement at 400 verified trophies. Either source grants the same reaction once.

All eight existing defaults stay free. Equip up to four reactions from the synced inventory. The room verifies the authenticated player's equipped earned reactions at join and preserves that list across reconnects. If you change your selection in a lobby or match, join a new room to use the change online. Guests can still use all eight default reactions. These reactions stay outside simulation and replay data.
