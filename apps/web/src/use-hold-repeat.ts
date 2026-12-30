import { useCallback, useEffect, useRef, type MouseEvent, type PointerEvent } from 'react';

/** Wait before a held stepper starts repeating, then the gap between repeats. */
const HOLD_DELAY_MS = 400;
const REPEAT_MS = 70;

/**
 * Press-and-hold for stepper buttons. One press steps once; holding keeps stepping,
 * the way a native spin button does. Recordings showed people clicking the slice
 * position arrows 10 to 20 times in a row to walk a station along the board.
 *
 * Returns props for a button. `fire` gets whether Shift was held, for a bigger step.
 * Keyboard activation (Enter/Space, a click with `detail === 0`) steps once.
 */
export function useHoldRepeat() {
  const timer = useRef<number | undefined>(undefined);
  const stop = useCallback(() => {
    window.clearTimeout(timer.current);
    window.clearInterval(timer.current);
    timer.current = undefined;
  }, []);
  useEffect(() => stop, [stop]);

  return useCallback(
    (fire: (shift: boolean) => void) => ({
      onPointerDown: (e: PointerEvent<HTMLButtonElement>) => {
        if (e.button !== 0) return;
        // Keep focus where it is (the field beside the steppers) and stop the press
        // turning into a text selection while it is held.
        e.preventDefault();
        const shift = e.shiftKey;
        stop();
        fire(shift);
        timer.current = window.setTimeout(() => {
          timer.current = window.setInterval(() => fire(shift), REPEAT_MS);
        }, HOLD_DELAY_MS);
      },
      onPointerUp: stop,
      onPointerLeave: stop,
      onPointerCancel: stop,
      onClick: (e: MouseEvent<HTMLButtonElement>) => {
        // A pointer press already stepped on pointerdown; only keyboard clicks remain.
        if (e.detail === 0) fire(e.shiftKey);
      },
    }),
    [stop],
  );
}
