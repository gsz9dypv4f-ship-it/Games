/** Keep the latest heading and bullets in sync with the first entry in CHANGELOG.md. */
export const LATEST_RELEASE = {
  heading: '2026-12-08 — Titan and iPhone fixes',
  bullets: [
    "Titan joins as a GOD card. The Snap clears both sides' troops, but leaves towers and buildings standing.",
    'Fixed an iPhone graphics issue that could make troop models appear black.',
    'Home-screen installs now update card art and models without clearing your progress. Close and reopen the app once if you are still running the old version.',
  ],
} as const;
