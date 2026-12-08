# Classic relay integration boundary

The 3D prototype is a local, unranked Battle. No existing Room, public or friend
queue, tournament ticket, replay upload, or production protocol opts into it.
The stock Room currently rejects a ticket carrying a Classic marker, including
same-ticket retries. It quarantines snapshots with that marker before replaying
them. Quarantine removes tournament receipt eligibility, not merely socket access:
a normal expired tournament produces a loss receipt. An unchanged stock snapshot
still reconstructs exactly the same world and can resume or settle.

This gate is necessary because Room confirms world ticks solely from seat
horizons, restores by stepping through the confirmed horizon, and can emit
terminal receipts. Classic's Simulation intentionally stops at an unresolved
barrier. Letting a Classic configuration through the stock restore loop would
leave the same world tick forever, while the stock live step loop could advertise
confirmed ticks the world never reached. Do not enable a protocol flag around
that mismatch.

## Minimum next vertical slice

- Use a distinct, server-admitted, unranked local relay capability, not a public
  query parameter, tournament ticket, or the provisional replay number. The
  same stock Room configuration paths continue to reject it.
- In Room's confirm loop, stop before bots, pending-input removal, and
  frame-log mutation at barrier world tick T. Flush the prefix only through T-1;
  start a server-owned decision deadline after playable countdown. Command and
  horizon messages need a generation for this new lane so old buffered inputs
  cannot cross the boundary. Stable epoch/seat checks let the relay ignore
  duplicate, stale and cross-seat picks. Confirm the canonical picks in seat
  order, resume T once, and require new-generation horizons after T.
- Persist the confirmed prefix, barrier generation, absolute deadline, and
  selections before sending an offer or new confirmation. A reconnect after
  deadline cannot restart the timer; resolve left for missing seats exactly once.
  Resume sends only that authenticated seat's private options and pick status.
- Merely sending per-seat offers does not hide draws, because today's Classic
  draw seed is reproducible from the client-visible match seed and decks. Use a
  separate server-held stream and a match-start commitment, revealing only the
  completed barrier effects on the live wire. Replay verification needs a
  post-match, server-authenticated transcript/reveal and a newly reconciled
  schema; clients must not mint settleable outcomes.
- Test with real local Room/Worker sockets and real lockstep clients for normal
  choice, all-picks early, absolute-time expiry, disconnect/restart, replay
  equivalence, packet privacy, no rewards, and unchanged stock version/replay
  vectors. Keep the existing Classic replay number preview-only.
