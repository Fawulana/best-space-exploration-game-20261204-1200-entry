// Keyboard and pointer input. Held keys give a thrust vector; one-shot presses (start, pause,
// mute) are queued as bit flags and taken once by the loop, so a press between two frames is
// never lost and never counted twice. A click on a body names it the navigation target; a click
// elsewhere clears the target.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_MUTE = 4;

const THRUST_KEYS = {
  ArrowUp: [0, -1], KeyW: [0, -1],
  ArrowDown: [0, 1], KeyS: [0, 1],
  ArrowLeft: [-1, 0], KeyA: [-1, 0],
  ArrowRight: [1, 0], KeyD: [1, 0],
};
const CONFIRM = new Set(['Space', 'Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const INTERACT = new Set(['KeyE']);

export function createInput(target, onClick) {
  const held = new Set();
  let interact = false;
  let actions = 0;

  window.addEventListener('keydown', (event) => {
    if (event.code in THRUST_KEYS) held.add(event.code);
    else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (event.code === 'KeyM') {
      if (!event.repeat) actions |= ACTION_MUTE;
    } else if (INTERACT.has(event.code)) interact = true;
    else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    held.delete(event.code);
    if (INTERACT.has(event.code)) interact = false;
  });
  // A key released while the tab is hidden never sends keyup: let go of everything on blur.
  window.addEventListener('blur', () => {
    held.clear();
    interact = false;
  });
  target.addEventListener('pointerdown', (event) => {
    actions |= ACTION_CONFIRM;
    if (onClick) onClick(event);
  });

  return {
    /** The thrust vector from the held keys, each component -1, 0 or 1. */
    thrust() {
      let x = 0;
      let y = 0;
      for (const code of held) {
        x += THRUST_KEYS[code][0];
        y += THRUST_KEYS[code][1];
      }
      return { x: Math.max(-1, Math.min(1, x)), y: Math.max(-1, Math.min(1, y)) };
    },
    /** True while the interact key (E) is held: scan and mine. */
    interacting() {
      return interact;
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}
