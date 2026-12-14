// Keyboard and pointer input for a turn-based game. Every press is queued as one small event and
// taken once by the loop, so a key tap between frames is never lost. Arrow keys and WASD walk the
// cursor one grid step; Enter confirms, Space waits, Escape cancels and R restarts the battle.
export const INPUT_MOVE = 'move';
export const INPUT_CONFIRM = 'confirm';
export const INPUT_WAIT = 'wait';
export const INPUT_CANCEL = 'cancel';
export const INPUT_RESTART = 'restart';
export const INPUT_POINTER = 'pointer';
export const INPUT_HOVER = 'hover';

const MOVES = {
  ArrowUp: [0, -1],
  KeyW: [0, -1],
  ArrowDown: [0, 1],
  KeyS: [0, 1],
  ArrowLeft: [-1, 0],
  KeyA: [-1, 0],
  ArrowRight: [1, 0],
  KeyD: [1, 0],
};

export function createInput(target) {
  let presses = [];

  window.addEventListener('keydown', (event) => {
    const move = MOVES[event.code];
    if (move) {
      presses.push({ type: INPUT_MOVE, dc: move[0], dr: move[1] });
    } else if (event.code === 'Enter') {
      if (!event.repeat) presses.push({ type: INPUT_CONFIRM });
    } else if (event.code === 'Space') {
      if (!event.repeat) presses.push({ type: INPUT_WAIT });
    } else if (event.code === 'Escape') {
      if (!event.repeat) presses.push({ type: INPUT_CANCEL });
    } else if (event.code === 'KeyR') {
      if (!event.repeat) presses.push({ type: INPUT_RESTART });
    } else {
      return;
    }
    event.preventDefault();
  });

  target.addEventListener('pointerdown', (event) => {
    presses.push({ type: INPUT_POINTER, x: event.clientX, y: event.clientY });
    event.preventDefault();
  });

  target.addEventListener('pointermove', (event) => {
    presses.push({ type: INPUT_HOVER, x: event.clientX, y: event.clientY });
  });

  return {
    /** Every queued key or pointer event since the last call. */
    take() {
      const taken = presses;
      presses = [];
      return taken;
    },
  };
}
