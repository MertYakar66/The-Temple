import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Settings } from './Settings';
import { SiriSetup } from './SiriSetup';
import { CalendarConnect } from './CalendarConnect';
import { useStore } from '../store/useStore';

const mocks = vi.hoisted(() => ({ loadSiri: vi.fn(), loadCalendar: vi.fn() }));
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { uid: 'owner', providerData: [] } }) }));
vi.mock('../contexts/IphoneCalendarContext', () => ({ useIphoneCalendar: () => ({ snapshot: null, error: null }) }));
vi.mock('../hooks/useDarkMode', () => ({ useDarkMode: () => ({ theme: 'light', setTheme: vi.fn(), isDark: false }) }));
vi.mock('../lib/firestoreSync', () => ({ deleteUserCloudData: vi.fn() }));
vi.mock('../lib/siriToken', () => ({ loadSiriConfig: mocks.loadSiri, generateSiriToken: vi.fn(), revokeSiriToken: vi.fn() }));
vi.mock('../lib/calendarConnection', () => ({ loadCalendarConnection: mocks.loadCalendar, saveCalendarConnection: vi.fn(), disconnectCalendar: vi.fn(), functionUrl: (name: string) => `https://example.test/${name}` }));

function open(path: string) {
  return render(<MemoryRouter initialEntries={[path]}><Routes>
    <Route path="/" element={<h1>Today's workout</h1>} />
    <Route path="/settings" element={<Settings />} />
    <Route path="/settings/siri" element={<SiriSetup />} />
    <Route path="/settings/calendar" element={<CalendarConnect />} />
  </Routes></MemoryRouter>);
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.loadSiri.mockResolvedValue(null);
  mocks.loadCalendar.mockResolvedValue(null);
  useStore.getState().resetStore();
  useStore.getState().setUser({
    id: 'owner', name: 'Athlete', height: 180, weight: 80, age: 30,
    trainingGoal: 'strength', experienceLevel: 'advanced', equipment: 'full_gym',
    unitSystem: 'metric', onboardingCompleted: true, createdAt: '2026-10-05', updatedAt: '2026-10-05',
  });
});
afterEach(() => cleanup());

it('can leave Settings opened directly with no prior browser history', () => {
  open('/settings');
  fireEvent.click(screen.getByRole('link', { name: 'Home' }));
  expect(screen.getByRole('heading', { name: "Today's workout" })).toBeInTheDocument();
});

describe.each([
  { path: '/settings/siri', button: /Siri Integration/, heading: 'Ask Siri about your day', load: mocks.loadSiri, loading: 'Loading Siri settings…' },
  { path: '/settings/calendar', button: /iPhone Calendar/, heading: 'Calendar & Reminders', load: mocks.loadCalendar, loading: 'Loading calendar connection…' },
])('$path navigation', ({ path, button, heading, load, loading }) => {
  it('returns through Settings to Home without cycling back into setup', async () => {
    open('/settings');
    fireEvent.click(screen.getByRole('button', { name: button }));
    expect(await screen.findByRole('heading', { name: heading })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: 'Settings' }));
    expect(screen.getByRole('heading', { name: 'Settings' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: 'Home' }));
    expect(screen.getByRole('heading', { name: "Today's workout" })).toBeInTheDocument();
  });

  it('can exit directly to Home while the connection request is pending', () => {
    load.mockReturnValue(new Promise(() => {}));
    open(path);
    expect(screen.getByText(loading)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: 'Home' }));
    expect(screen.getByRole('heading', { name: "Today's workout" })).toBeInTheDocument();
  });
});
