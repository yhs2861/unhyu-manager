import { NavLink } from 'react-router-dom';
import { MarineIcon } from './MarineIcons';

const navigationItems = [
  { path: '/', label: '홈', icon: 'home', end: true },
  { path: '/input', label: '입력', icon: 'input' },
  { path: '/calendar', label: '달력', icon: 'calendar' },
  { path: '/statistics', label: '통계', icon: 'statistics' },
  { path: '/settings', label: '설정', icon: 'settings' },
] as const;

function BottomNavigation() {
  return (
    <nav className="bottom-navigation" aria-label="하단 메뉴">
      {navigationItems.map((item) => (
        <NavLink
          className={({ isActive }) => (isActive ? 'bottom-nav-item active' : 'bottom-nav-item')}
          end={item.path === '/'}
          key={item.path}
          to={item.path}
        >
          <span aria-hidden="true"><MarineIcon name={item.icon}/></span>
          <strong>{item.label}</strong>
        </NavLink>
      ))}
    </nav>
  );
}

export default BottomNavigation;
