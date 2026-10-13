import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ loginWithGoogle: vi.fn(), login: vi.fn(), signup: vi.fn(), resetPassword: vi.fn() }));
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => mocks }));
import { Login } from './Login';
import { Signup } from './Signup';

beforeEach(() => vi.resetAllMocks());
afterEach(cleanup);
describe.each([['login', Login], ['signup', Signup]] as const)('Google %s', (_name, Page) => {
  it('explains unauthorized preview origins and allows retry', async () => {
    mocks.loginWithGoogle.mockRejectedValueOnce({ code: 'auth/unauthorized-domain' }).mockResolvedValueOnce(undefined);
    render(<MemoryRouter><Page /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Continue with Google' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('localhost');
    expect(screen.getByRole('button', { name: 'Continue with Google' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Continue with Google' }));
    await waitFor(() => expect(mocks.loginWithGoogle).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
  it('explains a blocked popup instead of reporting an unknown error', async () => {
    mocks.loginWithGoogle.mockRejectedValue({ code: 'auth/popup-blocked' });
    render(<MemoryRouter><Page /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Continue with Google' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Allow popups');
  });
});
