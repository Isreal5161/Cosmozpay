import FeatureUnavailablePage from '../components/FeatureUnavailablePage';

function SecurityPage() {
  return <FeatureUnavailablePage
    title="Security"
    description="Review administrator security activity and account protection."
    relatedPage={{ label: 'user security sessions', to: '/users' }}
  />;
}

export default SecurityPage;
