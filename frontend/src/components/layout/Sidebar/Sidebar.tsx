import { Link, NavLink, useLocation } from 'react-router-dom';
import { HealthIndicator } from '../HealthIndicator/HealthIndicator';
import { GearIcon } from './GearIcon';
import styles from './Sidebar.module.css';

const LINKS = [
  { to: '/', label: 'Chat' },
  { to: '/documents', label: 'Documents' },
  { to: '/ingestion', label: 'Ingestion' },
  { to: '/search', label: 'Search' },
  { to: '/settings', label: 'Settings', icon: <GearIcon /> },
];

export function Sidebar() {
  const { pathname } = useLocation();
  const inChat = pathname.startsWith('/chat/');

  return (
    <aside className={styles.sidebar}>
      <Link to="/" className={styles.brand}>
        {import.meta.env.VITE_APP_NAME}
      </Link>
      <nav aria-label="Main" className={styles.nav}>
        {LINKS.map(({ to, label, icon }) => (
          <NavLink
            key={to}
            to={to}
            end
            className={({ isActive }) =>
              `${styles.link} ${isActive || (to === '/' && inChat) ? styles.active : ''}`
            }
          >
            {icon}
            {label}
          </NavLink>
        ))}
      </nav>
      <HealthIndicator />
    </aside>
  );
}
