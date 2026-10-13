import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { RestTimer } from './RestTimer';

afterEach(() => { cleanup(); vi.useRealTimers(); });
it('catches up after backgrounding and preserves remaining time while paused', () => {
  vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 9, 4, 12));
  render(<RestTimer defaultSeconds={180} onClose={() => {}} />);
  expect(screen.getByText('3:00')).toBeInTheDocument();
  act(() => { vi.setSystemTime(new Date(2026, 9, 4, 12, 2)); window.dispatchEvent(new Event('focus')); });
  expect(screen.getByText('1:00')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Pause rest timer' }));
  act(() => vi.advanceTimersByTime(30_000));
  expect(screen.getByText('1:00')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Resume rest timer' }));
  act(() => vi.advanceTimersByTime(10_000));
  expect(screen.getByText('0:50')).toBeInTheDocument();
});
