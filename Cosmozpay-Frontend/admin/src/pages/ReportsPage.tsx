import FeatureUnavailablePage from '../components/FeatureUnavailablePage';

function ReportsPage() {
  return <FeatureUnavailablePage
    title="Reports & Analytics"
    description="Explore user, transaction, and revenue reporting."
    relatedPage={{ label: 'Finance', to: '/finance' }}
  />;
}

export default ReportsPage;
