import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import AdminFeedback, { presentAdminError } from './AdminFeedback';

describe('Admin feedback', () => {
  afterEach(() => cleanup());

  it('uses a clear message for a known provider setup error and keeps safe detail expandable', () => {
    const error = presentAdminError(
      new Error('configured provider record was not found'),
      'The request could not be completed.',
    );
    render(
      <AdminFeedback
        kind="error"
        message={error.message}
        diagnostic={error.diagnostic}
      />,
    );

    expect(screen.getByRole('alert').textContent).toContain(
      'Configure the provider before starting catalogue synchronization.',
    );
    const details = screen.getByText('Diagnostic details');
    expect(details.closest('details')?.open).toBe(false);
    fireEvent.click(details);
    expect(details.closest('details')?.open).toBe(true);
  });

  it('omits sensitive technical details and uses the caller context for unknown errors', () => {
    const error = presentAdminError(
      new Error('Connection failed: database password token hidden'),
      'Products could not be loaded. Refresh and try again.',
    );
    expect(error.message).toBe('Products could not be loaded. Refresh and try again.');
    expect(error.diagnostic).toBeUndefined();
  });
});
