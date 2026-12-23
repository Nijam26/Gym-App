import { Component, useCallback, useContext, useEffect, useState, type ErrorInfo, type ReactNode } from 'react';
import { Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import type { SessionUser } from '@shared/types';
import type { Permission } from '@shared/permissions';
import { hasAnyPermission } from '@shared/permissions';
import { AuthContext } from './context/AuthContext';
import { AppearanceProvider } from './context/AppearanceContext';
import { ThemeProvider } from './context/ThemeContext';
import { api, errorMessage } from './lib/api';
import { AppShell } from './components/layout/AppShell';
import { AccessDenied, LoadingState } from './components/ui/Card';
import { Brand } from './components/ui/Brand';
import { Button } from './components/ui/Button';
import { LoginPage } from './pages/LoginPage';
import { SetupPage } from './pages/SetupPage';
import { DashboardPage } from './pages/DashboardPage';
import { MembersPage } from './pages/MembersPage';
import { MemberProfilePage } from './pages/MemberProfilePage';
import { PlansPage } from './pages/PlansPage';
import { MembershipsPage } from './pages/MembershipsPage';
import { AttendancePage } from './pages/AttendancePage';
import { PaymentsPage } from './pages/PaymentsPage';
import { StaffPage } from './pages/StaffPage';
import { ExpensesPage } from './pages/ExpensesPage';
import { EquipmentPage } from './pages/EquipmentPage';
import { ReportsPage } from './pages/ReportsPage';
import { SettingsPage } from './pages/SettingsPage';

function BootScreen({ message = 'Opening your gym workspace…', error, onRetry }: { message?: string; error?: string | null; onRetry?: () => void }) {
  return (
    <div className="boot-screen">
      <div className="boot-screen__card">
        <Brand subtitle="Gym operations" />
        {error ? (
          <>
            <div className="boot-screen__error">
              <AlertTriangle size={18} aria-hidden="true" />
              <span>{error}</span>
            </div>
            {onRetry ? (
              <Button variant="secondary" icon={<RefreshCw size={15} aria-hidden="true" />} onClick={onRetry}>
                Try again
              </Button>
            ) : null}
          </>
        ) : (
          <>
            <LoadingState label={message} />
            <p className="boot-screen__hint">Your database stays on this computer.</p>
          </>
        )}
      </div>
    </div>
  );
}

function PermissionGate({ permissions, children }: { permissions: Permission[]; children: ReactNode }) {
  const context = useContext(AuthContext);
  if (!context || !hasAnyPermission(context.user.permissions, permissions)) return <AccessDenied />;
  return <>{children}</>;
}

class AppErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error): { error: Error } {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[gymflow] renderer error:', error, info);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="boot-screen">
          <div className="boot-screen__card">
            <Brand subtitle="Gym operations" />
            <div className="boot-screen__error">
              <AlertTriangle size={18} aria-hidden="true" />
              <span>Something went wrong while drawing this screen. Your data is safe.</span>
            </div>
            <Button variant="secondary" icon={<RefreshCw size={15} aria-hidden="true" />} onClick={() => window.location.reload()}>
              Reload GYMFlow
            </Button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export function App() {
  const navigate = useNavigate();
  const [booted, setBooted] = useState(false);
  const [bootError, setBootError] = useState<string | null>(null);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [gymName, setGymName] = useState('your gym');
  const [user, setUser] = useState<SessionUser | null>(null);
  const [bootNonce, setBootNonce] = useState(0);

  useEffect(() => {
    let active = true;
    setBooted(false);
    setBootError(null);
    api()
      .auth.setupStatus()
      .then((status) => {
        if (!active) return;
        setNeedsSetup(status.needsSetup);
        if (status.gymName) setGymName(status.gymName);
        if (status.needsSetup) {
          setBooted(true);
          return;
        }
        return api()
          .auth.me()
          .then((me) => {
            if (!active) return;
            setUser(me);
            setBooted(true);
          });
      })
      .catch((error: unknown) => {
        if (!active) return;
        setBootError(errorMessage(error));
        setBooted(true);
      });
    return () => {
      active = false;
    };
  }, [bootNonce]);

  const logout = useCallback(async () => {
    await api().auth.logout();
    setUser(null);
    navigate('/', { replace: true });
  }, [navigate]);

  if (!booted) {
    return (
      <ThemeProvider>
        <BootScreen />
      </ThemeProvider>
    );
  }
  if (bootError) {
    return (
      <ThemeProvider>
        <BootScreen error={bootError} onRetry={() => setBootNonce((value) => value + 1)} />
      </ThemeProvider>
    );
  }
  if (needsSetup) {
    return (
      <ThemeProvider>
        <SetupPage
          onSetup={(created) => {
            setNeedsSetup(false);
            setUser(created);
            navigate('/', { replace: true });
          }}
        />
      </ThemeProvider>
    );
  }
  if (!user) {
    return (
      <ThemeProvider>
        <LoginPage gymName={gymName} onLogin={(signedIn) => setUser(signedIn)} />
      </ThemeProvider>
    );
  }

  return (
    <AuthContext.Provider value={{ user, logout }}>
      <AppearanceProvider key={user.id} userId={user.id}>
        <AppErrorBoundary>
          <Routes>
          <Route element={<AppShell />}>
            <Route
              index
              element={
                <PermissionGate permissions={['dashboard.view']}>
                  <DashboardPage />
                </PermissionGate>
              }
            />
            <Route
              path="members"
              element={
                <PermissionGate permissions={['members.view']}>
                  <MembersPage />
                </PermissionGate>
              }
            />
            <Route
              path="members/:id"
              element={
                <PermissionGate permissions={['members.view']}>
                  <MemberProfilePage />
                </PermissionGate>
              }
            />
            <Route
              path="memberships"
              element={
                <PermissionGate permissions={['subscriptions.view']}>
                  <MembershipsPage />
                </PermissionGate>
              }
            />
            <Route
              path="plans"
              element={
                <PermissionGate permissions={['plans.view']}>
                  <PlansPage />
                </PermissionGate>
              }
            />
            <Route
              path="attendance"
              element={
                <PermissionGate permissions={['attendance.view']}>
                  <AttendancePage />
                </PermissionGate>
              }
            />
            <Route
              path="payments"
              element={
                <PermissionGate permissions={['payments.view']}>
                  <PaymentsPage />
                </PermissionGate>
              }
            />
            <Route
              path="staff"
              element={
                <PermissionGate permissions={['trainers.view', 'staff.view']}>
                  <StaffPage />
                </PermissionGate>
              }
            />
            <Route
              path="expenses"
              element={
                <PermissionGate permissions={['expenses.view']}>
                  <ExpensesPage />
                </PermissionGate>
              }
            />
            <Route
              path="equipment"
              element={
                <PermissionGate permissions={['equipment.view']}>
                  <EquipmentPage />
                </PermissionGate>
              }
            />
            <Route
              path="reports"
              element={
                <PermissionGate permissions={['reports.view']}>
                  <ReportsPage />
                </PermissionGate>
              }
            />
            <Route
              path="settings"
              element={
                <PermissionGate
                  permissions={['settings.view', 'users.manage', 'roles.manage', 'backup.manage', 'restore.manage', 'audit.view']}
                >
                  <SettingsPage />
                </PermissionGate>
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
          </Routes>
        </AppErrorBoundary>
      </AppearanceProvider>
    </AuthContext.Provider>
  );
}
