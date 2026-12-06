# First-battle coach

The first Battle screen offers **Guided practice** next to the normal **Battle vs Bot** option. Battle still follows the existing first-match, chest and card-upgrade flow for players who prefer to learn by playing.

In practice, the coach starts by showing card drag and the elixir bar. A real deployment moves the lesson to bridges and towers, projected using the live battle camera. Six simulation seconds after the deployment, the player gets a normal three-choice Chaos offer. An unanswered offer can auto-pick normally; it does not finish the lesson. Once the player picks an upgrade, they can finish and open their first Wooden Chest. Exiting unfinished practice is free and keeps the normal first-match path available.

On completion, the game submits the player's timed practice commands through the normal progress queue. The relay rebuilds the starter deck and soft bot from the seed and checks that the player legally deployed a card and manually picked an upgrade. This gives the same single starter chest as the original first battle without affecting wins, XP, trophies, quests or leaderboard results. The original battle and ranked/online timing and replay format do not change.

Cards, Trophy Road and Modes have a quiet first-open hint; viewing it sets a bounded, server-persisted flag. Chest reveals distinguish a first unlock from copies of a card already owned. The unlock badge respects reduced motion.

## Phone smoke

1. Start fresh at 390×845 in Medium and choose Guided practice. Verify the card and elixir highlights do not block input.
2. Exit practice and re-enter. Drag an affordable card onto the blue side. The bridge and tower labels should follow the 3D camera.
3. Tap a real Chaos offer. Finish practice and open the ready Wooden Chest. Verify the gilded Collection Unlock badge appears for a newly unlocked card, not for copies.
4. Open Cards, dismiss its first-open tip, switch tabs and reload. The tip must not return. Verify the first card-upgrade prompt is still present until the player completes that step.
5. On a second fresh profile, choose Battle directly. It must start without the coach.
