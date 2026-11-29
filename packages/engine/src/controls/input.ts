// Input sources all write into one shared InputState each frame.

export interface InputState {
  /** -1 (left) .. 1 (right) */
  strafe: number;
  /** -1 (back) .. 1 (forward) */
  forward: number;
  sprint: boolean;
  /** accumulated look delta since last frame, radians (+x = turn right, +y = look down) */
  lookX: number;
  lookY: number;
}

export function createInputState(): InputState {
  return { strafe: 0, forward: 0, sprint: false, lookX: 0, lookY: 0 };
}

export interface InputSource {
  /** called every frame before the controller reads the state */
  update(state: InputState, dt: number): void;
  dispose(): void;
}
