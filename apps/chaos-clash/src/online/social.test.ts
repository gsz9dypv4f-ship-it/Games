import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Profile } from '@games/chaos-core';
import { Social, type FriendsList } from './social';
import { api } from './account';

vi.mock('./account', () => ({
  api: vi.fn(), relayBase: () => 'wss://relay.invalid',
  isError: (x: { error?: unknown }) => typeof x?.error === 'string',
}));

class Socket {
  static OPEN = 1;
  static all: Socket[] = [];
  readyState = 0;
  onopen?: () => void;
  onclose?: () => void;
  onerror?: () => void;
  onmessage?: (e: { data: string }) => void;
  sent: unknown[] = [];
  constructor(readonly url: string) { Socket.all.push(this); }
  open() { this.readyState = Socket.OPEN; this.onopen?.(); }
  msg(m: unknown) { this.onmessage?.({ data: JSON.stringify(m) }); }
  send(s: string) { this.sent.push(JSON.parse(s)); }
  close() { this.readyState = 3; this.onclose?.(); }
}
const person = (id: string) => ({ account: { id, key: 'local-key', tag: '5555' } }) as Profile;
const lists = (name = ''): FriendsList => ({ friends: [], incoming: name ? [{ id: 'friend', name, tag: '1234', trophies: 0, best: 0, level: 1, fav: null, wins: 0 }] : [], outgoing: [], blocked: [] });
const inbox = () => ({ type: 'invite', from: { id: 'sender', name: 'Friend', tag: '3456' }, code: 'ABC-DE2', mode: '2v2', team: 1, at: Date.now() });
const setup = () => {
  let profile = person('player-a');
  const social = new Social(() => profile);
  const invited = vi.fn();
  social.onInvite = invited;
  social.start();
  return { social, invited, switchToB: () => { profile = person('player-b'); social.restart(); } };
};

describe('friend channel over an unreliable socket', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-06T05:00:00Z'));
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    vi.stubGlobal('WebSocket', Socket);
    Socket.all = [];
    vi.mocked(api).mockReset().mockResolvedValue(lists());
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it('reconnects even if the first socket opens but authentication acknowledgement is dropped', async () => {
    const { social } = setup();
    Socket.all[0].open();
    await vi.advanceTimersByTimeAsync(8499);
    expect(Socket.all).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(Socket.all).toHaveLength(2);
    const ws = Socket.all[1];
    ws.open();
    social.setBattle(true);
    expect(ws.sent).toEqual([{ type: 'auth', key: 'local-key', status: 'online' }]);
    ws.msg({ type: 'ready' });
    expect(ws.sent.at(-1)).toEqual({ type: 'status', status: 'battle' });
    await vi.advanceTimersByTimeAsync(9000);
    expect(Socket.all).toHaveLength(2);
    ws.close();
    await vi.advanceTimersByTimeAsync(500);
    expect(Socket.all).toHaveLength(3);
  });

  it('ignores an old socket and duplicate, stale or malformed invites after reconnect, but accepts a new invite', async () => {
    const { invited } = setup();
    const first = Socket.all[0];
    first.open();
    const invite = inbox();
    first.msg(invite); // cannot arrive before relay acknowledgement
    expect(invited).not.toHaveBeenCalled();
    first.msg({ type: 'ready' });
    first.msg(invite);
    expect(invited).toHaveBeenLastCalledWith(expect.objectContaining({ code: 'ABCDE2', team: 1, at: invite.at }));
    first.close();
    await vi.advanceTimersByTimeAsync(500);
    const second = Socket.all[1];
    second.open();
    first.msg({ ...invite, at: Date.now() });
    second.msg({ type: 'ready' });
    second.msg(invite);
    second.msg({ ...inbox(), at: Date.now() - 130_000 });
    second.msg({ ...inbox(), code: 'not a code' });
    second.msg({ ...inbox(), mode: '1v1', team: 1 });
    expect(invited).toHaveBeenCalledTimes(1);
    second.msg(inbox());
    expect(invited).toHaveBeenCalledTimes(2);
  });

  it('does not retry a rejected account; switching profiles cancels old callbacks and refreshes', async () => {
    const { social, invited, switchToB } = setup();
    const first = Socket.all[0];
    first.open();
    first.msg({ type: 'error', code: 'forbidden' });
    await vi.advanceTimersByTimeAsync(30_000);
    expect(Socket.all).toHaveLength(1);
    let resolve!: (value: FriendsList) => void;
    vi.mocked(api).mockImplementationOnce(() => new Promise((r) => { resolve = r; }));
    const stale = social.refresh();
    switchToB();
    const second = Socket.all[1];
    expect(second.url).toContain('id=player-b');
    first.msg(inbox());
    second.open();
    second.msg({ type: 'ready' });
    resolve(lists('Old profile'));
    await stale;
    expect(social.list.incoming).toEqual([]);
    expect(invited).not.toHaveBeenCalled();
  });

  it('keeps a newer friends refresh when an older response arrives last', async () => {
    const { social } = setup();
    let resolve!: (value: FriendsList) => void;
    vi.mocked(api)
      .mockImplementationOnce(() => new Promise((r) => { resolve = r; }))
      .mockResolvedValueOnce(lists('New response'));
    const older = social.refresh();
    await social.refresh();
    resolve(lists('Old response'));
    await older;
    expect(social.list.incoming[0]?.name).toBe('New response');
  });

  it('normalizes an outgoing room code and preserves only 2v2 team preference', async () => {
    const { social } = setup();
    vi.mocked(api).mockResolvedValue({ sent: true, busy: false });
    expect((await social.invite('friend', '1v1', ' bad ')).ok).toBe(false);
    expect(api).not.toHaveBeenCalled();
    expect((await social.invite('friend', '1v1', ' abc-de2 ', 0)).ok).toBe(true);
    expect(api).toHaveBeenLastCalledWith(expect.anything(), 'invite', { who: 'friend', mode: '1v1', code: 'ABCDE2' });
    expect((await social.invite('friend', '2v2', 'ABCDE2', 1)).ok).toBe(true);
    expect(api).toHaveBeenLastCalledWith(expect.anything(), 'invite', { who: 'friend', mode: '2v2', code: 'ABCDE2', team: 1 });
  });
});
