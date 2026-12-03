# Card and chaos-upgrade balance results

Generated 2026-12-03 by a bot-vs-bot balance run (480 battles per row; a few borderline cards were run twice with different deck draws and pooled to 960).

## How it was measured

- **Card win rate:** one side's deck always holds the card; the other side's deck never does. Both decks are otherwise random (8 cards, at most one Mythic). Bots on both sides take chaos offers every 45 s, as in a real battle. Difficulty rotates weak / average / strong, and sides alternate. Target: **45-55%**.
- **UNSTOPPABLE win rate:** as above, but the side with the card is handed that card's UNSTOPPABLE at the start (the other side still gets normal offers). Target: **clearly above 50%, at most about 75%**.
- ± is the 95% margin of error (about ±4.5 points at 480 battles).

## Summary

- Cards inside 45-55%: **45 of 45**
- UNSTOPPABLEs between 52% and 76%: **45 of 45** (average 63.9%)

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
| Beehive | 54.8% ± 4.5 | Hive Queen | 75.4% ± 2.7 |
| Cyber Yeti | 54.7% ± 4.5 | Ice Fortress | 72.1% ± 4 |
| Laser Drone | 54.3% ± 2.6 (1440) | Death Ray | 62.5% ± 3.1 |
| Alien Swarm | 54.2% ± 4.5 | Endless Hive | 60.6% ± 4.4 |
| Void Colossus | 53.5% ± 4.5 | World Eater | 74.9% ± 3.9 |
| Mecha Shark | 53.5% ± 4.5 | Jaws | 58.2% ± 4.4 |
| Storm Wyrm | 53.4% ± 4.5 | Hurricane | 54.4% ± 4.5 |
| Jetpack Chimp | 53.3% ± 4.5 | King Chimp | 70.1% ± 4.1 |
| Mirror Knight | 53.1% ± 4.5 | Aegis | 75.6% ± 3.8 |
| Bubble Cannon | 52.6% ± 4.5 | Bubble Prison | 57.1% ± 4.4 |
| Phoenix | 51.8% ± 4.5 | Eternal Flame | 55.0% ± 4.5 |
| Raptor Rider | 51.8% ± 4.5 | Apex Predator | 62.9% ± 4.3 |
| Goo Monster | 51.8% ± 4.5 | Gelatinous Cube | 62.8% ± 4.3 |
| Lantern Ghost | 51.7% ± 4.5 | Phantom Legion | 69.7% ± 4.1 |
| Mech Titan | 51.6% ± 4.5 | Titanfall | 74.7% ± 3.9 |
| Sky Harpoon | 51.4% ± 4.5 | Sky Whaler | 64.0% ± 4.3 |
| Sewer Rats | 51.2% ± 4.5 | Rat Tide | 53.8% ± 4.5 |
| Raven Queen | 51.2% ± 4.5 | Queen of Night | 62.0% ± 4.3 |
| Pogo Bot | 50.9% ± 4.5 | Meteor Pogo | 65.4% ± 4.3 |
| Sabre-tooth | 50.7% ± 4.5 | Ice Age Hunter | 57.5% ± 4.4 |
| Thunder Rhino | 50.5% ± 4.5 | Thunder God | 73.1% ± 4 |
| Gravity Well | 50.4% ± 4.5 | Black Hole | 52.8% ± 4.5 |
| Freeze Pulse | 50.2% ± 4.5 | Absolute Zero | 65.5% ± 4.3 |
| Ninja Frog | 50.1% ± 4.5 | Shinobi Master | 57.7% ± 4.4 |
| Firefly Drones | 49.6% ± 4.5 | Supernova Swarm | 69.0% ± 4.1 |
| Skate Goblins | 49.3% ± 4.5 | Rocket Skates | 56.8% ± 4.4 |
| Mushroom Mob | 49.1% ± 4.5 | Spore Bloom | 54.2% ± 4.5 |
| Plasma Bomb | 49.0% ± 4.5 | Chain Reaction | 54.1% ± 3.2 |
| Graffiti Kid | 48.9% ± 4.5 | Masterpiece | 71.0% ± 4.1 |
| Octo Overlord | 48.9% ± 4.5 | Kraken Brood | 70.2% ± 4.1 |
| Meteor Strike | 48.9% ± 4.5 | Extinction Event | 55.4% ± 4.4 |
| Tesla Coil | 48.8% ± 4.5 | Storm Tower | 70.3% ± 4.1 |
| Portal | 48.5% ± 4.5 | Dimension Door | 53.5% ± 4.5 |
| Woolly Mammoth | 48.3% ± 3.2 (960) | Mammoth Stampede | 62.0% ± 4.3 |
| Time Warp | 47.9% ± 4.5 | Chrono Break | 63.6% ± 4.3 |
| Junk Golem | 47.9% ± 4.5 | Junk Avalanche | 75.1% ± 3.9 |
| Scrap Bot | 47.4% ± 4.5 | Scrap Kaiju | 62.2% ± 4.3 |
| Turret | 47.3% ± 4.5 | Mega Fortress | 72.9% ± 4 |
| Healing Rain | 47.3% ± 4.5 | Monsoon | 59.1% ± 4.4 |
| Snowball Roller | 46.5% ± 4.5 | Snowball Earth | 66.9% ± 4.2 |
| Hacker | 46.3% ± 4.5 | Total Takeover | 67.7% ± 4.2 |
| Rocket Kid | 46.1% ± 4.5 | Nuke Kid | 58.4% ± 4.4 |
| Tar Pit | 45.6% ± 2.6 (1440) | Swamp Monster | 65.7% ± 4.2 |
| Street Brawler | 45.5% ± 4.5 | Colossal Brawler | 65.6% ± 4.2 |
| Boom Box | 45.2% ± 4.5 | Sonic Boom | 64.9% ± 4.3 |
