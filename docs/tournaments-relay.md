# Tournament challenge relay

Tournament rounds are separate from the ladder, normal battle rewards, quests, and Daily Chaos Events. Nothing in the existing sync operation format changes.

- One free 12-win/3-loss run per player, per mode, per UTC Monday-to-Monday window. A draw does not change either counter.
- A 15-minute reservation locks one Room, opponent seed, server-owned loadout and weekly rule. The seed is not in the ticket response. The authenticated owner connects to that Room; rejoining resumes its persisted confirmed simulation, command prefix and opponent state. Leaving or not returning before the deadline counts as a loss.
- The Room alone runs the match clock, accepts commands, and settles win/loss/draw. It persists the terminal result before contacting the private Directory endpoint; delivery is retried and an acknowledged duplicate has no effect. No browser result can settle a challenge. The client replay is still checked for fidelity, but missing replay upload does not void the Room's result.
- Weekly modes rotate through Triple Elixir, Mirror Match, All-UNSTOPPABLE and Sudden Death. Draft Chaos waits for its interactive pick flow. Each supported rule is pinned to its canonical Daily Chaos rotation ID.
- Silver, Gold, Legendary and Chaos chests at 3, 6, 9 and 12 wins, respectively. The grant uses the server's existing chest economy and is committed in the same transaction as the milestone claim. Unclaimed prizes can be collected for four weeks.

The feature requires a matching relay (`/health` advertises `features.tournaments`). The relay alone does not add a menu or deploy a preview.

`POST /api/tournament` accepts the existing account/authentication and protocol fields, `mode` (`regular` or `weekly`), and an `action`:

| Action | Extra input | Successful response |
| --- | --- | --- |
| read | — | `period, endsAt, event?, entry, active, catchUp` |
| enter | — | `period, endsAt, event?, entry` |
| start | `deck` | `ticket:{room, period, mode, issued, expires, event?}` |
| claim | `period, tier` | `entry, reward` |

After `start`, connect to `/ws/tournament/<room>` and send a normal authenticated create hello. The Room responds with the saved session token and either starts or resumes one match. The existing token rejoin path is `/ws/rejoin/<room>`. Leaving uses the normal WebSocket `leave` message. The client can refresh `read` after the Room result; settlement may take a short time to reach the Directory.

For authoritative local checks, run `npx vitest run apps/chaos-relay/test/tournament.test.ts apps/chaos-relay/test/tournament-store.test.ts packages/chaos-online/src/tournamentRoom.test.ts`. These cover real Room reconnection, weekly replay, the progression-neutral Room result, SQLite transaction rollback, and the verified chest claim.
