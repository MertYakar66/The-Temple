import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CalendarConnect } from './CalendarConnect';
import { SiriSetup } from './SiriSetup';
const mocks = vi.hoisted(() => ({ save: vi.fn(), generate: vi.fn() }));
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { uid: 'owner' } }) }));
vi.mock('../contexts/IphoneCalendarContext', () => ({ useIphoneCalendar: () => ({ snapshot: null, error: null }) }));
vi.mock('../lib/calendarConnection', () => ({ loadCalendarConnection: async () => null, saveCalendarConnection: mocks.save, disconnectCalendar: vi.fn(), functionUrl: (name: string) => `https://example.test/${name}` }));
vi.mock('../lib/siriToken', () => ({ loadSiriConfig: async () => null, generateSiriToken: mocks.generate, revokeSiriToken: vi.fn() }));
beforeEach(() => vi.resetAllMocks());
afterEach(() => cleanup());

describe.each([
  { name: 'Calendar', Component: CalendarConnect, button: 'Create private connection', timezone: 'Workout timezone', save: mocks.save },
  { name: 'Siri', Component: SiriSetup, button: 'Create Siri key', timezone: 'Timezone', save: mocks.generate },
])('$name setup errors', ({ Component, button, timezone, save }) => {
  it('identifies denied permissions instead of blaming a valid timezone', async () => {
    save.mockRejectedValue({ code: 'permission-denied' });
    render(<MemoryRouter><Component /></MemoryRouter>);
    const create = await screen.findByRole('button', { name: button });
    fireEvent.change(screen.getByLabelText(timezone), { target: { value: 'Europe/Istanbul' } });
    fireEvent.click(create);
    expect(await screen.findByRole('alert')).toHaveTextContent('integration permissions need to be updated');
    expect(screen.getByRole('alert')).toHaveTextContent('timezone is not the cause');
    expect(create).toBeEnabled();
  });
  it('validates timezone before attempting a save', async () => {
    render(<MemoryRouter><Component /></MemoryRouter>);
    const create = await screen.findByRole('button', { name: button });
    fireEvent.change(screen.getByLabelText(timezone), { target: { value: 'Invalid/Timezone' } });
    fireEvent.click(create);
    expect(await screen.findByRole('alert')).toHaveTextContent('valid timezone');
    expect(save).not.toHaveBeenCalled();
  });
  it('trims input and reports connection failures separately', async () => {
    save.mockRejectedValue({ code: 'unavailable' });
    render(<MemoryRouter><Component /></MemoryRouter>);
    const create = await screen.findByRole('button', { name: button });
    fireEvent.change(screen.getByLabelText(timezone), { target: { value: '  Europe/Istanbul  ' } });
    fireEvent.click(create);
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be reached');
    expect(save).toHaveBeenCalledWith('owner', 'Europe/Istanbul');
  });
});
