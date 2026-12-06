/** Pure presentation helpers, no rules or command generation. */
export function aimedAbilityHint(kind: string | undefined): string | null {
  switch (kind) {
    case 'dive': return 'Tap where to dive';
    case 'blackhole': return 'Tap where to open the Black Hole';
    case 'worldsplitter': return 'Tap the ground where Riftjaw should erupt';
    default: return null;
  }
}

export function formatOfferTime(ticks: number, tickRate: number): string {
  return `${Math.max(0, Math.ceil(ticks / tickRate))}s`;
}
