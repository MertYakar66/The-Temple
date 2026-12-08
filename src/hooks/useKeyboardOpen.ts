import { useEffect, useState } from 'react';

// Input types that never raise the on-screen keyboard (pickers, toggles, buttons).
const NO_KEYBOARD_TYPES = new Set([
  'button', 'checkbox', 'color', 'date', 'datetime-local', 'file', 'hidden',
  'image', 'month', 'radio', 'range', 'reset', 'submit', 'time', 'week',
]);

/** True when `el` is a connected, editable text field that brings up the on-screen keyboard. */
export function isKeyboardTarget(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement) || !el.isConnected) return false;
  if (el.isContentEditable) return true;
  if (el instanceof HTMLTextAreaElement) return !el.readOnly && !el.disabled;
  if (el instanceof HTMLInputElement) return !NO_KEYBOARD_TYPES.has(el.type) && !el.readOnly && !el.disabled;
  return false;
}

// jsdom has no matchMedia; treat that as touch so the hook stays testable.
const isTouch = () =>
  typeof window.matchMedia !== 'function' || window.matchMedia('(pointer: coarse)').matches;

/**
 * True while the user is typing in a text field on a touch device.
 *
 * iOS Safari keeps `position: fixed` bars on the layout viewport while the
 * keyboard is up (only the visual viewport shrinks), so bottom bars float over
 * the content and slide as the page scrolls. Callers hide them meanwhile.
 */
export function useKeyboardOpen(): boolean {
  const [open, setOpen] = useState(() => isTouch() && isKeyboardTarget(document.activeElement));

  useEffect(() => {
    if (!isTouch()) return; // mouse + hardware keyboard: nothing floats, keep bars visible
    let timer: number | undefined;
    const recheck = () => {
      window.clearTimeout(timer);
      // Field-to-field hops fire focusout before focusin; wait so the bar doesn't flash.
      timer = window.setTimeout(() => setOpen(isKeyboardTarget(document.activeElement)), 50);
    };
    const onFocusIn = (event: FocusEvent) => {
      window.clearTimeout(timer);
      setOpen(isKeyboardTarget(event.target));
    };
    const viewport = window.visualViewport;
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', recheck);
    // A focused field that unmounts fires no focusout, but the keyboard closing resizes the visual viewport.
    viewport?.addEventListener('resize', recheck);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', recheck);
      viewport?.removeEventListener('resize', recheck);
    };
  }, []);

  return open;
}
