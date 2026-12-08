import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { isKeyboardTarget, useKeyboardOpen } from './useKeyboardOpen';
import { BottomNav } from '../components/layout/BottomNav';

function Probe({ showName = true }: { showName?: boolean }) {
  const typing = useKeyboardOpen();
  return (
    <>
      <output data-testid="state">{typing ? 'typing' : 'idle'}</output>
      <input aria-label="Weight" type="number" />
      <input aria-label="Notes" />
      {showName && <input aria-label="Name" />}
      <textarea aria-label="Comment" />
      <input aria-label="Done" type="checkbox" />
      <input aria-label="Date" type="date" />
      <input aria-label="Locked" readOnly />
      <select aria-label="Unit"><option>kg</option></select>
      <button>Save</button>
    </>
  );
}
const state = () => screen.getByTestId('state').textContent;
const focus = (label: string) => act(() => { screen.getByLabelText(label).focus(); });
const settle = () => act(() => { vi.advanceTimersByTime(60); });

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('isKeyboardTarget', () => {
  it('accepts text-entry fields and rejects pickers, toggles, buttons and read-only fields', () => {
    render(<Probe />);
    for (const label of ['Weight', 'Notes', 'Comment']) expect(isKeyboardTarget(screen.getByLabelText(label))).toBe(true);
    for (const label of ['Done', 'Date', 'Locked', 'Unit']) expect(isKeyboardTarget(screen.getByLabelText(label))).toBe(false);
    expect(isKeyboardTarget(screen.getByRole('button', { name: 'Save' }))).toBe(false);
    expect(isKeyboardTarget(null)).toBe(false);
  });
});

describe('useKeyboardOpen', () => {
  it('is true while a text field has focus and false shortly after blur', () => {
    render(<Probe />);
    expect(state()).toBe('idle');
    focus('Weight');
    expect(state()).toBe('typing');
    act(() => { screen.getByLabelText('Weight').blur(); });
    expect(state()).toBe('typing'); // debounced, so a field-to-field hop never flashes the bar
    settle();
    expect(state()).toBe('idle');
  });

  it('stays true when focus hops between fields', () => {
    render(<Probe />);
    focus('Weight');
    focus('Notes');
    settle();
    expect(state()).toBe('typing');
  });

  it('ignores controls that do not raise the keyboard', () => {
    render(<Probe />);
    for (const label of ['Done', 'Date', 'Unit', 'Locked']) {
      focus(label);
      settle();
      expect(state()).toBe('idle');
    }
    act(() => { screen.getByRole('button', { name: 'Save' }).focus(); });
    expect(state()).toBe('idle');
  });

  it('recovers when the focused field unmounts (no focusout; the keyboard closing resizes the viewport)', () => {
    const viewport = new EventTarget();
    vi.stubGlobal('visualViewport', viewport);
    const { rerender } = render(<Probe />);
    focus('Name');
    expect(state()).toBe('typing');
    rerender(<Probe showName={false} />);
    act(() => { viewport.dispatchEvent(new Event('resize')); });
    settle();
    expect(state()).toBe('idle');
  });

  it('starts true when mounted with a field already focused', () => {
    render(<input aria-label="Outside" />);
    focus('Outside');
    function Late() { return <output data-testid="state">{useKeyboardOpen() ? 'typing' : 'idle'}</output>; }
    render(<Late />);
    expect(state()).toBe('typing');
  });

  it('never hides anything with a mouse (fine pointer)', () => {
    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: false }));
    render(<Probe />);
    focus('Notes');
    settle();
    expect(state()).toBe('idle');
  });
});

describe('BottomNav', () => {
  it('hides while typing and comes back after blur', () => {
    render(<MemoryRouter><BottomNav /><input aria-label="Reps" type="number" /></MemoryRouter>);
    expect(screen.getByRole('navigation')).toBeInTheDocument();
    focus('Reps');
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    act(() => { screen.getByLabelText('Reps').blur(); });
    settle();
    expect(screen.getByRole('link', { name: 'Workout' })).toBeInTheDocument();
  });
});
