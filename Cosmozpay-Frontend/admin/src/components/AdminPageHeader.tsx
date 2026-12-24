import type { ReactNode } from 'react';

interface AdminPageHeaderProps {
  title: string;
  description: string;
  actions?: ReactNode;
  eyebrow?: string;
}

function AdminPageHeader({ title, description, actions, eyebrow }: AdminPageHeaderProps) {
  return (
    <header className="admin-page-header">
      <div>
        {eyebrow && <p className="admin-page-eyebrow">{eyebrow}</p>}
        <h1 className="page-heading">{title}</h1>
        <p>{description}</p>
      </div>
      {actions && <div className="admin-page-header-actions">{actions}</div>}
    </header>
  );
}

export default AdminPageHeader;
