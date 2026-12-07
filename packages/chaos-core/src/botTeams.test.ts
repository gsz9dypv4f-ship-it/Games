import { describe, expect, it } from 'vitest';
import { pairedDefenseLane } from './bot';
import type { Seat } from './simTypes';

describe('2v2 bot defense coordination', () => {
  it('splits comparable threats between teammates in both camera orientations', () => {
    const seats: Seat[] = [0, 1, 2, 3];
    expect(seats.map((seat) => pairedDefenseLane(seat, [5, 5], [0, 0], [false, false])))
      .toEqual([0, 1, 1, 0]);
  });

  it('supports the other lane when the assigned lane has enough allied cover', () => {
    expect(pairedDefenseLane(0, [5, 5], [6, 0], [false, false])).toBe(1);
    expect(pairedDefenseLane(1, [5, 5], [0, 6], [false, false])).toBe(0);
    expect(pairedDefenseLane(0, [10, 3], [50, 0], [false, false])).toBe(0);
  });

  it('reinforces urgent and sole active threats rather than sticking to an assigned lane', () => {
    expect(pairedDefenseLane(0, [9, 3], [0, 9], [false, true])).toBe(1);
    expect(pairedDefenseLane(0, [0, 6], [0, 8], [false, false])).toBe(1);
    expect(pairedDefenseLane(1, [6, 0], [8, 0], [false, false])).toBe(0);
  });
});
