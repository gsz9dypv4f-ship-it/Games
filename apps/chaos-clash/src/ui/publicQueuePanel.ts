type QueueReply = { state: 'searching' | 'confirming'; ticket: string } |
  { state: 'matched'; ticket: string; code: string } | { state: 'expired' | 'cancelled' } |
  { error: string; message: string };
type QueueRequest = (kind: 'enter' | 'poll' | 'cancel', ticket?: string) => Promise<QueueReply>;
const POLL_MS = 1400;
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/** Arena World modal. The relay decides matches, never the browser. */
export function openPublic2v2(mount: HTMLElement, supported: () => Promise<boolean>, request: QueueRequest, join: (code: string, release: () => void) => void) {
  const sheet = document.createElement('dialog');
  sheet.className = 'cc-public-2v2';
  sheet.setAttribute('aria-labelledby', 'cc-public-2v2-title');
  const title = document.createElement('h2');
  title.id = 'cc-public-2v2-title';
  title.textContent = 'Find a 2v2 match';
  const status = document.createElement('p');
  status.role = 'status';
  status.textContent = 'Checking the relay…';
  const close = document.createElement('button');
  close.type = 'button';
  close.textContent = 'Cancel search';
  sheet.append(title, status, close);
  mount.append(sheet);
  sheet.showModal();
  close.focus();
  let stopped = false, ticket: string | undefined, cancellationSent = false;
  const release = () => {
    if (ticket && !cancellationSent) {
      cancellationSent = true;
      void request('cancel', ticket).catch(() => undefined);
    }
  };
  function cancel() {
    if (stopped) return;
    stopped = true;
    release();
    sheet.close();
    sheet.remove();
  }
  function fail(message: string) {
    if (!stopped) { status.textContent = message; close.textContent = 'Back'; }
  }
  close.onclick = cancel;
  sheet.addEventListener('cancel', event => { event.preventDefault(); cancel(); });
  void (async () => {
    try {
      if (!await supported()) {
        fail('Public matchmaking is not on this relay yet. You can still use a private 2v2 room.');
        return;
      }
      if (stopped) return;
      status.textContent = 'Looking for an opponent…';
      let response = await request('enter');
      while (true) {
        if ('ticket' in response) ticket = response.ticket;
        // An enter can arrive after Cancel. Release that exact ticket.
        if (stopped) { release(); return; }
        if ('error' in response) { fail(response.message); return; }
        if (response.state === 'matched') {
          if (!/^[A-HJKMNP-Z2-9]{6}$/.test(response.code)) { fail('Could not confirm the room. Try again.'); return; }
          stopped = true;
          sheet.close();
          sheet.remove();
          join(response.code, release);
          return;
        }
        if (response.state === 'expired' || response.state === 'cancelled') {
          fail('This search ended. Open Game Modes to try again.');
          return;
        }
        status.textContent = response.state === 'confirming' ? 'Player found. Confirming both seats…' : 'Looking for an opponent…';
        await wait(POLL_MS);
        if (stopped) return;
        response = await request('poll', ticket);
      }
    } catch {
      release();
      fail('Could not reach the relay. Check your connection and try again.');
    }
  })();
  return cancel;
}
