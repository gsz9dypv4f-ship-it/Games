# Friend invites after a dropped connection

This change covers the friend presence/invite channel. It keeps the existing Cloudflare
player directory, authentication, room admission, and 2v2 seat checks. It does not create
a matchmaking queue, alter commands or replays, or store invites for offline delivery.

- A lost authentication acknowledgement no longer leaves the channel stuck indefinitely.
  A disconnected chat retries after about 0.5 seconds, with capped increasing delays and
  random jitter. A rejected account does not loop.
- Until the directory acknowledges authentication, the client does not show any invites.
  Delayed, malformed, and duplicate invites are ignored; a deliberate new invite still works.
  Room codes are normalized with the same rules as manual joins.
- On account switch, socket callbacks and pending API responses for the previous account
  cannot populate the new account's friends list. A slower friends-list refresh cannot
  overwrite a newer completed refresh.
- There is no offline invite mailbox. If the directory says your friend is offline,
  send a room link or invite them again when they reconnect.

The deterministic socket test drops the first handshake acknowledgement, drops the
established connection, delivers old socket and duplicate messages, and reverses the order
of two list responses. It uses the same browser client code as the game.
