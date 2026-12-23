import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  BadgeCheck,
  BarChart3,
  Dumbbell,
  LayoutDashboard,
  Layers3,
  LogOut,
  Menu,
  ReceiptText,
  ScanLine,
  Settings,
  UserCog,
  UsersRound,
  WalletCards,
  X
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { Permission } from '@shared/permissions';
import { hasAnyPermission } from '@shared/permissions';
import { formatLongDate } from '@shared/dates';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { errorMessage } from '../../lib/api';
import { Avatar } from '../ui/Card';
import { Brand } from '../ui/Brand';
import { ThemeToggle } from '../ui/ThemeToggle';

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  permissions: Permission[];
  end?: boolean;
}

const WORKSPACE_NAV: NavItem[] = [
  { to: '/', label: 'Overview', icon: LayoutDashboard, permissions: ['dashboard.view'], end: true },
  { to: '/members', label: 'Members', icon: UsersRound, permissions: ['members.view'] },
  { to: '/attendance', label: 'Attendance', icon: ScanLine, permissions: ['attendance.view'] },
  { to: '/memberships', label: 'Memberships', icon: BadgeCheck, permissions: ['subscriptions.view'] },
  { to: '/plans', label: 'Plans', icon: Layers3, permissions: ['plans.view'] },
  { to: '/payments', label: 'Payments', icon: WalletCards, permissions: ['payments.view'] },
  { to: '/staff', label: 'Trainers & Staff', icon: UserCog, permissions: ['trainers.view', 'staff.view'] },
  { to: '/expenses', label: 'Expenses', icon: ReceiptText, permissions: ['expenses.view'] },
  { to: '/equipment', label: 'Equipment', icon: Dumbbell, permissions: ['equipment.view'] },
  { to: '/reports', label: 'Reports', icon: BarChart3, permissions: ['reports.view'] }
];

const SYSTEM_NAV: NavItem[] = [
  {
    to: '/settings',
    label: 'Settings',
    icon: Settings,
    permissions: ['settings.view', 'users.manage', 'roles.manage', 'backup.manage', 'restore.manage', 'audit.view']
  }
];

function SidebarLink({ item, onNavigate }: { item: NavItem; onNavigate: () => void }) {
  const Icon = item.icon;
  return (
    <NavLink
      to={item.to}
      end={item.end}
      onClick={onNavigate}
      className={({ isActive }) => `nav-link${isActive ? ' nav-link--active' : ''}`}
    >
      <Icon size={17} strokeWidth={2} aria-hidden="true" />
      <span>{item.label}</span>
    </NavLink>
  );
}

export function AppShell() {
  const { user, logout } = useAuth();
  const toast = useToast();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  useEffect(() => {
    setSidebarOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!sidebarOpen) return;
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSidebarOpen(false);
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [sidebarOpen]);

  const workspace = WORKSPACE_NAV.filter((item) => hasAnyPermission(user.permissions, item.permissions));
  const system = SYSTEM_NAV.filter((item) => hasAnyPermission(user.permissions, item.permissions));

  async function handleLogout() {
    try {
      await logout();
    } catch (error) {
      toast.error(errorMessage(error));
    }
  }

  return (
    <div className="app-shell">
      <button
        type="button"
        className={`sidebar-scrim${sidebarOpen ? ' sidebar-scrim--open' : ''}`}
        aria-label="Close navigation"
        tabIndex={sidebarOpen ? 0 : -1}
        onClick={() => setSidebarOpen(false)}
      />
      <aside className={`sidebar${sidebarOpen ? ' sidebar--open' : ''}`} aria-label="Main navigation">
        <div className="sidebar__brand">
          <Brand to="/" className="brand--sidebar" />
          <button
            type="button"
            className="icon-btn sidebar__close"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close navigation"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <nav className="sidebar__nav">
          {workspace.length > 0 ? (
            <>
              <div className="sidebar__group-label">Workspace</div>
              {workspace.map((item) => (
                <SidebarLink key={item.to} item={item} onNavigate={() => setSidebarOpen(false)} />
              ))}
            </>
          ) : null}
          {system.length > 0 ? (
            <>
              <div className="sidebar__group-label">System</div>
              {system.map((item) => (
                <SidebarLink key={item.to} item={item} onNavigate={() => setSidebarOpen(false)} />
              ))}
            </>
          ) : null}
        </nav>
        <div className="sidebar__footer">
          <div className="sidebar__status">
            <span className="sidebar__status-dot" aria-hidden="true" />
            Local database · Offline ready
          </div>
          <div className="sidebar__user">
            <Avatar name={user.fullName} size="sm" className="avatar--sidebar" />
            <div className="sidebar__user-text">
              <span className="sidebar__user-name">{user.fullName}</span>
              <span className="sidebar__user-role">{user.roleName}</span>
            </div>
            <button type="button" className="icon-btn sidebar__logout" onClick={handleLogout} aria-label="Sign out" title="Sign out">
              <LogOut size={16} aria-hidden="true" />
            </button>
          </div>
        </div>
      </aside>
      <div className="app-main">
        <header className="topbar">
          <div className="topbar__left">
            <button
              type="button"
              className="icon-btn topbar__menu"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation"
              aria-expanded={sidebarOpen}
            >
              <Menu size={19} aria-hidden="true" />
            </button>
            <Brand subtitle="Gym operations" className="brand--mobile" />
            <span className="topbar__date">{formatLongDate()}</span>
          </div>
          <div className="topbar__right">
            <span className="topbar__local">
              <span className="topbar__local-dot" aria-hidden="true" />
              Local data
            </span>
            <ThemeToggle />
            <span className="topbar__avatar" title={`${user.fullName} · ${user.roleName}`}>
              <Avatar name={user.fullName} size="sm" />
            </span>
          </div>
        </header>
        <main className="content" id="main-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
