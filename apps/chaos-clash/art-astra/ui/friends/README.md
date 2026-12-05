# Friends & 2v2 | Bright Toy Enamel

**Approval art only.** Editable, static design targets for existing Friends routes and online room UI. No game logic, routes, network actions, accounts or gameplay changed.

## Review files

- **friends-filled / friends-empty**: enamel casing, profile strip, quick destinations, incoming and sent requests, all three presence labels, and Add Friends.
- **friends-add / friends-profile**: native-style bottom sheets for a name/tag and a friend’s profile. The typed example is illustrative, not submitted.
- **friends-2v2-room / friends-2v2-picker**: host room and teammate/opponent picker. Incoming invite popup is separate.
- **friends-before-after.jpg**, **requests-before-after.jpg**, **2v2-before-after.jpg**: real local game captures beside proposed art. The native filled list is scrolled so its requests are visible; one repeated online row is omitted from the compact illustration. The underlying list does not change.
- **friends-assets.svg**: blank row and panel surfaces, skins, and 24 × 24 original icon symbols. Source layers also appear in each screen SVG.

Each PNG is 780 × 1690 px for a 390 × 845 CSS px phone. Use the approved Home palette: keyline #182D63, cream #FFF4D7, blue #64B9FF, gold #FFE16F, mint #85F2AD, and warm coral for rival and destructive states. Fredoka 650/700 is the existing shared art-handoff font from Home, SIL OFL; no duplicate font file. Use a system-rounded fallback and accessible system inputs. Main text uses navy on pale panels; ivory display letters retain a ~2.4–3.6 px perimeter. Dynamic labels stay separate.

| Existing area | Preserve in implementation |
|---|---|
| Friends panel | Online, in-battle and offline sorting; separate Accept, Decline, Cancel and Unblock. Keep the no-name/service-disabled and no-online states, live trophies, XP, coins and gems. |
| Friends shortcuts | Existing 1v1, 2v2, Clubs, Chat and Leaderboard entry points, including unavailable/coming-soon states. |
| Add friend | Live name/tag input and validation, Enter submission, keyboard inset, and a status region for feedback. |
| Friend profile | Both invite modes with actual eligibility; keep Remove/Block confirmation. |
| Online 2v2 lobby and picker | Live room code, share, team labels, Ready/Reconnecting/Bot states, host-only Start, guest waiting, actual bot-fill rules and narrow-screen-safe picker. |

Use 44 × 44 CSS px or larger hit regions, including close/decline/invite icons and each of the two team options. A decorative face under 44 px uses padding for the larger hit target. Preserve safe-area insets and browser zoom while the page scrolls independently of navigation. Native capture topbar is 42 px and bottom tabs take the last 70 px. The home indicator is illustrative and never replaces OS chrome. Long names can wrap or ellipsize with their accessible label intact; stack secondary controls on narrow devices. Treat decorative art as hidden from the accessibility tree. Use visible focus, not color alone for state, and a 2 px short press transition without moving hit targets; honor reduced motion. The SVGs have no scripts or remote assets.
