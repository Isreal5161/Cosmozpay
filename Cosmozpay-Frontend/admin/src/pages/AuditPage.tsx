import FeatureUnavailablePage from '../components/FeatureUnavailablePage';

function AuditPage() {
  return <FeatureUnavailablePage
    title="Audit Logs"
    description="Review persisted administrative actions and their outcomes."
    relatedPage={{ label: 'user activity', to: '/users' }}
  />;
}

export default AuditPage;
