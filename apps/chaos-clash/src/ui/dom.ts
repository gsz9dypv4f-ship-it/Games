// Tiny DOM helpers shared by every screen.

/** a new element with an optional class and inner HTML */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
}

/** text made safe to put inside HTML (player names, room codes) */
export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** a game button (with the little press bounce) */
export function button(html: string, cls: string, onClick: () => void): HTMLButtonElement {
  const b = el('button', `cc-btn ${cls}`, html);
  b.type = 'button';
  b.addEventListener('click', onClick);
  b.addEventListener('pointerdown', () => { b.classList.remove('bounce'); void b.offsetWidth; b.classList.add('bounce'); });
  return b;
}
