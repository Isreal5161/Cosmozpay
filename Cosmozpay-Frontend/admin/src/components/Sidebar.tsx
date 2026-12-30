import { NavLink, useNavigate } from 'react-router-dom';
import { useAdminAuth } from '../auth/AdminAuthContext';

const navigationGroups = [
  {
    label: 'Overview',
    links: [{ to: '/', label: 'Dashboard' }],
  },
  {
    label: 'Customer operations',
    links: [
      { to: '/users', label: 'Users' },
      { to: '/wallet', label: 'Wallet' },
      { to: '/transactions', label: 'Transactions' },
      { to: '/payments', label: 'Payments' },
      { to: '/notifications', label: 'Notifications' },
    ],
  },
  {
    label: 'Catalogue',
    links: [
      { to: '/products', label: 'Product Catalogue' },
      { to: '/provider-costs', label: 'Provider Pricing' },
    ],
  },
  {
    label: 'Provider operations',
    links: [
      { to: '/provider-operations', label: 'Provider Connections' },
    ],
  },
  {
    label: 'Risk & support',
    links: [
      { to: '/kyc', label: 'KYC' },
      { to: '/fraud', label: 'Fraud' },
      { to: '/support', label: 'Support' },
    ],
  },
  {
    label: 'Finance & reporting',
    links: [
      { to: '/finance', label: 'Finance' },
      { to: '/reports', label: 'Reports' },
    ],
  },
  {
    label: 'Administration',
    links: [
      { to: '/merchants', label: 'Merchants' },
      { to: '/staff', label: 'Staff' },
      { to: '/settings', label: 'Settings' },
      { to: '/security', label: 'Security' },
      { to: '/marketing', label: 'Marketing' },
      { to: '/audit', label: 'Audit' },
      { to: '/api', label: 'API' },
      { to: '/monitoring', label: 'Monitoring' },
    ],
  },
];

function Sidebar() {
  const { logout } = useAdminAuth();
  const navigate = useNavigate();

  async function handleLogout() {
    await logout();
    navigate('/login', { replace: true });
  }

  return (
    <aside className="sidebar">
      <div className="sidebar-brand">
        <span className="sidebar-brand-mark" aria-hidden="true">C</span>
        <span className="sidebar-brand-name">CosmozPay<small>ADMIN</small></span>
      </div>
      <nav className="sidebar-navigation" aria-label="Primary navigation">
        {navigationGroups.map((group) => (
          <section className="sidebar-navigation-group" key={group.label}>
            <h2>{group.label}</h2>
            <div>
              {group.links.map((link) => (
                <NavLink
                  key={link.to}
                  to={link.to}
                  end={link.to === '/'}
                  className={({ isActive }) => (isActive ? 'nav-link active' : 'nav-link')}
                >
                  {link.label}
                </NavLink>
              ))}
            </div>
          </section>
        ))}
      </nav>
      <button className="sidebar-logout" type="button" onClick={() => void handleLogout()}>
        Sign out
      </button>
    </aside>
  );
}

export default Sidebar;
