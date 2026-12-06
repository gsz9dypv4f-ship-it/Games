# Card and chaos-upgrade balance results

Generated 2026-12-05 by a bot-vs-bot balance run (480 battles per row; a few borderline cards were run twice with different deck draws and pooled to 960).

## How it was measured

- **Card win rate:** one side's deck always holds the card; the other side's deck never does. Both decks are otherwise random (8 cards, at most one Mythic). Bots on both sides take chaos offers every 45 s, as in a real battle. Difficulty rotates weak / average / strong, and sides alternate. Target: **45-55%**.
- **UNSTOPPABLE win rate:** as above, but the side with the card is handed that card's UNSTOPPABLE at the start (the other side still gets normal offers). Target: **clearly above 50%, at most about 75%**.
- ± is the 95% margin of error (about ±4.5 points at 480 battles).

## Summary

- Cards inside 45-55%: **45 of 45**
- UNSTOPPABLEs between 52% and 76%: **45 of 45** (average 63.7%)

## Offer odds per battle phase (balance.ts CHAOS_ODDS)

| Phase | Rare | Epic | Legendary | UNSTOPPABLE |
|---|---|---|---|---|
| early | 70 | 27 | 3 | 0 |
| mid | 42 | 38 | 19 | 1 |
| double | 20 | 35 | 40 | 5 |
| overtime | 8 | 27 | 47 | 18 |

Weights per offered option (3 options per offer). About 1 offer in 10 over a full battle contains an UNSTOPPABLE (checked in chaos.test.ts).

## Every card

| Card | Card win rate | UNSTOPPABLE | With UNSTOPPABLE |
|---|---|---|---|
| Storm Wyrm | 54.4% ± 4.5 | Hurricane | 54.6% ± 4.5 |
| Mushroom Mob | 54.3% ± 3.2 (960) | Spore Bloom | 52.1% ± 4.5 |
| Sewer Rats | 53.3% ± 4.5 | Rat Tide | 61.5% ± 4.4 |
| Phoenix | 53.3% ± 4.5 | Eternal Flame | 58.1% ± 4.4 |
| Lantern Ghost | 53.3% ± 4.5 | Phantom Legion | 65.0% ± 4.3 |
| Bubble Cannon | 53.1% ± 4.5 | Bubble Prison | 62.5% ± 4.3 |
| Jetpack Chimp | 52.9% ± 4.5 | King Chimp | 72.1% ± 4 |
| Laser Drone | 52.9% ± 4.5 | Death Ray | 66.5% ± 4.2 |
| Goo Monster | 52.9% ± 4.5 | Gelatinous Cube | 58.5% ± 4.4 |
| Octo Overlord | 52.5% ± 4.5 | Kraken Brood | 70.8% ± 4.1 |
| Hacker | 52.3% ± 4.5 | Total Takeover | 66.3% ± 4.2 |
| Void Colossus | 52.3% ± 4.5 | World Eater | 71.0% ± 4.1 |
| Mirror Knight | 52.3% ± 4.5 | Aegis | 72.7% ± 4 |
| Sky Harpoon | 52.1% ± 4.5 | Sky Whaler | 71.9% ± 4 |
| Plasma Bomb | 51.5% ± 4.5 | Chain Reaction | 58.5% ± 4.4 |
| Firefly Drones | 51.5% ± 4.5 | Supernova Swarm | 75.2% ± 3.9 |
| Healing Rain | 51.5% ± 4.5 | Monsoon | 56.3% ± 4.4 |
| Raven Queen | 51.2% ± 4.5 | Queen of Night | 63.7% ± 4.3 |
| Alien Swarm | 51.2% ± 4.5 | Endless Hive | 58.8% ± 4.4 |
| Beehive | 50.6% ± 4.5 | Hive Queen | 68.3% ± 4.2 |
| Tesla Coil | 50.2% ± 4.5 | Storm Tower | 72.5% ± 4 |
| Turret | 50.0% ± 4.5 | Mega Fortress | 72.5% ± 4 |
| Portal | 50.0% ± 4.5 | Dimension Door | 55.8% ± 4.4 |
| Cyber Yeti | 49.6% ± 4.5 | Ice Fortress | 73.3% ± 4 |
| Sabre-tooth | 49.6% ± 4.5 | Ice Age Hunter | 56.7% ± 4.4 |
| Raptor Rider | 49.4% ± 4.5 | Apex Predator | 55.2% ± 4.4 |
| Thunder Rhino | 49.2% ± 4.5 | Thunder God | 69.6% ± 4.1 |
| Graffiti Kid | 49.0% ± 4.5 | Masterpiece | 73.8% ± 3.9 |
| Mecha Shark | 49.0% ± 4.5 | Jaws | 54.2% ± 4.5 |
| Meteor Strike | 48.8% ± 4.5 | Extinction Event | 61.5% ± 4.4 |
| Snowball Roller | 48.8% ± 4.5 | Snowball Earth | 61.7% ± 4.3 |
| Woolly Mammoth | 48.5% ± 4.5 | Mammoth Stampede | 61.3% ± 4.4 |
| Junk Golem | 48.5% ± 4.5 | Junk Avalanche | 75.8% ± 3.8 |
| Freeze Pulse | 48.1% ± 4.5 | Absolute Zero | 62.1% ± 4.3 |
| Boom Box | 47.7% ± 4.5 | Sonic Boom | 72.9% ± 4 |
| Scrap Bot | 47.5% ± 4.5 | Scrap Kaiju | 60.4% ± 4.4 |
| Pogo Bot | 47.5% ± 4.5 | Meteor Pogo | 57.5% ± 4.4 |
| Rocket Kid | 47.5% ± 4.5 | Nuke Kid | 64.2% ± 4.3 |
| Mech Titan | 47.1% ± 3.2 (960) | Titanfall | 61.9% ± 4.3 |
| Gravity Well | 46.9% ± 4.5 | Black Hole | 56.3% ± 4.4 |
| Skate Goblins | 46.7% ± 4.5 | Rocket Skates | 57.9% ± 4.4 |
| Tar Pit | 46.7% ± 4.5 | Swamp Monster | 63.5% ± 4.3 |
| Ninja Frog | 46.5% ± 4.5 | Shinobi Master | 57.5% ± 4.4 |
| Street Brawler | 46.0% ± 4.5 | Colossal Brawler | 61.0% ± 4.4 |
| Time Warp | 45.8% ± 4.5 | Chrono Break | 63.7% ± 4.3 |
