import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import FeatureUnavailablePage from './FeatureUnavailablePage';

describe('FeatureUnavailablePage', () => {
  afterEach(() => cleanup());

  it('explains that live data is not connected and links to a related live page', () => {
    render(
      <MemoryRouter>
        <FeatureUnavailablePage
          title="Reports & Analytics"
          description="Review reporting."
          relatedPage={{ label: 'Finance', to: '/finance' }}
        />
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: 'Reports & Analytics' })).toBeTruthy();
    expect(screen.getByText('Live Admin data and controls are not available here')).toBeTruthy();
    expect(screen.getByText(/Sample records and statistics are intentionally not displayed/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Go to Finance' }).getAttribute('href')).toBe('/finance');
  });
});
