import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { useAdminAuth } from '../auth/AdminAuthContext';
import Sidebar from './Sidebar';

vi.mock('../auth/AdminAuthContext', () => ({ useAdminAuth: vi.fn() }));

describe('Admin sidebar navigation', () => {
  afterEach(() => cleanup());

  it('groups every existing route and preserves sign out', async () => {
    const logout = vi.fn(async () => undefined);
    vi.mocked(useAdminAuth).mockReturnValue({
      admin: null,
      isAuthenticated: true,
      isInitializing: false,
      login: vi.fn(async () => false),
      verifyMfa: vi.fn(async () => undefined),
      logout,
      refreshSession: vi.fn(async () => undefined),
    });

    render(<MemoryRouter><Sidebar /></MemoryRouter>);

    expect(screen.getAllByRole('link')).toHaveLength(22);
    expect(screen.getByRole('navigation', { name: 'Primary navigation' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Catalogue' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Provider operations' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(logout).toHaveBeenCalledOnce());
  });
});
