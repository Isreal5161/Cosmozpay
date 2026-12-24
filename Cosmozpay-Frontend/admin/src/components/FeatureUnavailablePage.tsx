import { Link } from 'react-router-dom';
import AdminPageHeader from './AdminPageHeader';

interface FeatureUnavailablePageProps {
  title: string;
  description: string;
  relatedPage?: { label: string; to: string };
}

function FeatureUnavailablePage({ title, description, relatedPage }: FeatureUnavailablePageProps) {
  return (
    <main className="admin-page">
      <AdminPageHeader title={title} description={description} />
      <section className="panel admin-feature-placeholder" aria-labelledby="feature-unavailable-title">
        <span className="admin-status-pill is-neutral">Not connected</span>
        <div>
          <h2 id="feature-unavailable-title">Live Admin data and controls are not available here</h2>
          <p>
            This page has no live Admin API integration. Sample records and statistics are intentionally
            not displayed, and no actions on this page change platform data.
          </p>
          {relatedPage && (
            <Link className="admin-page-link" to={relatedPage.to}>
              Go to {relatedPage.label}
            </Link>
          )}
        </div>
      </section>
    </main>
  );
}

export default FeatureUnavailablePage;
