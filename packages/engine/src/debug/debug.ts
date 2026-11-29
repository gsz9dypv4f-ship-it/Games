import type GUI from 'lil-gui';

/** True when the page URL has ?debug (or &debug). */
export function isDebug(): boolean {
  return new URLSearchParams(location.search).has('debug');
}

/** lil-gui is only downloaded when the debug panel is actually used. */
export async function createDebugGui(title = 'Debug'): Promise<GUI> {
  const { default: GUIClass } = await import('lil-gui');
  const gui = new GUIClass({ title });
  // keep pointer events on the panel from steering the camera
  for (const t of ['pointerdown', 'mousedown', 'touchstart', 'click']) gui.domElement.addEventListener(t, (e) => e.stopPropagation());
  return gui;
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // fallback: download as a file
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    a.download = 'scan.json';
    a.click();
    return false;
  }
}
