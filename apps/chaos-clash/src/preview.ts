// The preview copy of the game (/Games/chaos-clash-preview/, built with VITE_PREVIEW=1) lives on the
// same web address as the live game, so it would share the live game's saved progress. Here, before
// anything else runs, every saved key gets a "preview:" prefix and the picture cache its own
// database. The preview then plays with its own separate save and never touches the real one.
// A small badge says which copy is open.
export const IS_PREVIEW = import.meta.env.VITE_PREVIEW === '1';

if (IS_PREVIEW && typeof Storage !== 'undefined') {
  const P = 'preview:';
  const proto = Storage.prototype;
  const get = proto.getItem, set = proto.setItem, remove = proto.removeItem;
  proto.getItem = function (k: string) { return get.call(this, P + k); };
  proto.setItem = function (k: string, v: string) { set.call(this, P + k, v); };
  proto.removeItem = function (k: string) { remove.call(this, P + k); };
  const badge = () => {
    const b = document.createElement('div');
    b.textContent = 'PREVIEW';
    b.setAttribute('aria-hidden', 'true');
    b.style.cssText = 'position:fixed;left:50%;bottom:calc(2px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);z-index:99999;'
      + 'font:700 10px/1 system-ui,sans-serif;letter-spacing:.12em;color:#fff;background:#e0306a;padding:3px 8px;border-radius:8px;pointer-events:none;opacity:.9';
    document.body.appendChild(b);
  };
  if (document.body) badge(); else addEventListener('DOMContentLoaded', badge);
}
