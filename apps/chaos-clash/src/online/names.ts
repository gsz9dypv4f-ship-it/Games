// A player who never set a name is called "You" (that's how their own screen
// labels them). Shown to the other player that reads as "You left the match",
// so the other side sees them as "Friend" instead.
export function friendlyNames(names: readonly string[], you: number): string[] {
  return names.map((n, i) => {
    const t = (n ?? '').trim();
    return i !== you && (!t || t.toLowerCase() === 'you') ? 'Friend' : n;
  });
}
