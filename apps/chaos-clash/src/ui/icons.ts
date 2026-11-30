// Small inline SVG icons (original, drawn here) used by the menus and HUD.
const svg = (body: string, vb = '0 0 24 24') => `<svg viewBox="${vb}" aria-hidden="true">${body}</svg>`;

export const ICON = {
  crown: (fill = '#ffcf33') => svg(`<path d="M2 8l5 4 5-7 5 7 5-4-2 11H4z" fill="${fill}" stroke="#17203a" stroke-width="1.8" stroke-linejoin="round"/><circle cx="12" cy="15" r="1.6" fill="#fff"/>`),
  trophy: svg('<path d="M7 3h10v5a5 5 0 0 1-10 0z" fill="#ffcf33" stroke="#17203a" stroke-width="1.8"/><path d="M7 5H3v1a4 4 0 0 0 4 4M17 5h4v1a4 4 0 0 1-4 4" fill="none" stroke="#17203a" stroke-width="1.8"/><path d="M10 13h4v3h3v4H7v-4h3z" fill="#e09b00" stroke="#17203a" stroke-width="1.8" stroke-linejoin="round"/>'),
  chest: svg('<path d="M3 10h18v10H3z" fill="#c98a3a" stroke="#17203a" stroke-width="1.8"/><path d="M3 10a9 5 0 0 1 18 0" fill="#e0a04a" stroke="#17203a" stroke-width="1.8"/><rect x="10" y="11" width="4" height="5" rx="1" fill="#ffcf33" stroke="#17203a" stroke-width="1.5"/>'),
  swords: svg('<path d="M4 3l9 9-2 2-9-9V3zM20 3l-9 9 2 2 9-9V3z" fill="#fff" stroke="#17203a" stroke-width="1.6" stroke-linejoin="round"/><path d="M6 16l2 2-3 3-2-2zM18 16l-2 2 3 3 2-2z" fill="#17203a"/>'),
  cards: svg('<rect x="3" y="5" width="11" height="15" rx="2" transform="rotate(-10 8 12)" fill="#4aa8ff" stroke="currentColor" stroke-width="1.8"/><rect x="10" y="4" width="11" height="15" rx="2" transform="rotate(8 15 11)" fill="#ffcf33" stroke="currentColor" stroke-width="1.8"/>'),
  shop: svg('<path d="M4 9h16l-1 11H5z" fill="#5cc94a" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M8 9V7a4 4 0 0 1 8 0v2" fill="none" stroke="currentColor" stroke-width="1.8"/>'),
  events: svg('<path d="M12 2l2.9 6.2 6.6.8-4.9 4.6 1.3 6.6L12 17l-5.9 3.2 1.3-6.6L2.5 9l6.6-.8z" fill="#ff8a3d" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>'),
  friends: svg('<circle cx="9" cy="8" r="3.5" fill="#e03df0" stroke="currentColor" stroke-width="1.8"/><circle cx="17" cy="9" r="2.8" fill="#4aa8ff" stroke="currentColor" stroke-width="1.8"/><path d="M2 20a7 6 0 0 1 14 0zM14 20a5 5 0 0 1 9-1v1z" fill="#e03df0" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>'),
  gear: svg('<path d="M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z" fill="#fff" stroke="currentColor" stroke-width="1.8"/><path d="M19.4 13.5l1.6 1.2-2 3.4-1.9-.7a7 7 0 0 1-1.6.9L15.2 20h-4l-.3-1.7a7 7 0 0 1-1.6-.9l-1.9.7-2-3.4 1.6-1.2a7 7 0 0 1 0-1.9L5.4 10.4l2-3.4 1.9.7a7 7 0 0 1 1.6-.9L11.2 5h4l.3 1.8a7 7 0 0 1 1.6.9l1.9-.7 2 3.4-1.6 1.2a7 7 0 0 1 0 1.9z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>'),
  soundOn: svg('<path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16 8a5 5 0 0 1 0 8M18.5 5.5a8.5 8.5 0 0 1 0 13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'),
  soundOff: svg('<path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16 9l5 6M21 9l-5 6" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>'),
  flag: svg('<path d="M5 21V3" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M5 4h12l-3 4 3 4H5" fill="#ff4a5a" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>'),
  lock: svg('<rect x="5" y="10" width="14" height="10" rx="2" fill="#ffcf33" stroke="#17203a" stroke-width="1.8"/><path d="M8 10V7a4 4 0 0 1 8 0v3" fill="none" stroke="#17203a" stroke-width="1.8"/>'),
};
