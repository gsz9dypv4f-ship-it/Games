// A player who never set a name is called "You" (that's how their own screen
// labels them). Shown to the other player that reads as "You left the match",
// so the other side sees them as "Friend" instead.
export function friendlyNames(names: readonly [string, string], you: 0 | 1): [string, string] {
  const out: [string, string] = [names[0], names[1]];
  const them = you === 0 ? 1 : 0;
  const n = (out[them] ?? '').trim();
  if (!n || n.toLowerCase() === 'you') out[them] = 'Friend';
  return out;
}
