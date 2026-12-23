import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  CalendarClock,
  CircleAlert,
  RefreshCw,
  ScanLine,
  TrendingUp,
  UserPlus,
  UsersRound,
  Wallet
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Area,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import { hasPermission } from '@shared/permissions';
import { formatDate as formatDisplayDate, formatShortDate, formatTime, monthKey } from '@shared/dates';
import { formatMoney } from '@shared/money';
import type { DashboardData } from '@shared/types';
import { useAsync } from '../hooks/useAsync';
import { api, errorMessage } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { Card, CardHeader, EmptyState, ErrorState, LoadingState, PageHeader, StatusBadge } from '../components/ui/Card';
import { ButtonLink } from '../components/ui/Button';
import { PAYMENT_ICONS } from '../lib/icons';
import { useChartColors } from '../lib/chart';
import { memberStatusMeta, formatCompactMoney, paymentMethodLabel } from '../lib/format';

function chartTooltipStyle(colors: ReturnType<typeof useChartColors>) {
  return {
    backgroundColor: colors.tooltipBackground,
    border: `1px solid ${colors.tooltipBorder}`,
    borderRadius: 10,
    color: colors.tooltipText,
    fontSize: 12,
    padding: '8px 10px',
    boxShadow: '0 12px 28px rgba(0, 0, 0, 0.22)'
  };
}

export function DashboardPage() {
  const { user } = useAuth();
  const colors = useChartColors();
  const { data, loading, error, reload } = useAsync<DashboardData>(() => api().reports.dashboard(), []);

  const canManageMembers = hasPermission(user.permissions, 'members.manage');
  const canManageAttendance = hasPermission(user.permissions, 'attendance.manage');

  const actions = (
    <>
      {canManageMembers ? (
        <ButtonLink to="/members?new=1" variant="secondary" icon={<UserPlus size={16} aria-hidden="true" />}>
          Add member
        </ButtonLink>
      ) : null}
      {canManageAttendance ? (
        <ButtonLink to="/attendance" variant="primary" icon={<ScanLine size={16} aria-hidden="true" />}>
          Check in member
        </ButtonLink>
      ) : null}
    </>
  );

  if (loading && !data) {
    return (
      <>
        <PageHeader
          eyebrow="Dashboard"
          title="Overview"
          description="Today's operations at a glance — membership health, front-desk activity and collections."
          actions={actions}
        />
        <Card>
          <LoadingState label="Loading today's activity…" />
        </Card>
      </>
    );
  }

  if (error && !data) {
    return (
      <>
        <PageHeader
          eyebrow="Dashboard"
          title="Overview"
          description="Today's operations at a glance — membership health, front-desk activity and collections."
          actions={actions}
        />
        <Card>
          <ErrorState message={error} onRetry={reload} />
        </Card>
      </>
    );
  }

  if (!data) return null;

  const { kpis, revenueSeries, membershipGrowth, upcomingExpiries, recentPayments, recentAttendance } = data;
  const hasRevenue = revenueSeries.some((point) => point.collectedPaisa > 0 || point.billedPaisa > 0);
  const hasGrowth = membershipGrowth.some((point) => point.newMembers > 0);
  const tooltipStyle = chartTooltipStyle(colors);
  const now = new Date();
  const focusMonth = monthKey(now);

  return (
    <>
      <PageHeader
        eyebrow="Dashboard"
        title="Overview"
        description="Today's operations at a glance — membership health, front-desk activity and collections."
        actions={actions}
      />

      <div className="stat-grid">
        <div className="stat-card">
          <div className="stat-card__top">
            <span className="stat-card__label">Active members</span>
            <span className="stat-card__icon">
              <UsersRound size={17} aria-hidden="true" />
            </span>
          </div>
          <div className="stat-card__value">{kpis.activeMembers.toLocaleString()}</div>
          <div className="stat-card__meta">Currently covered by an active membership</div>
        </div>
        <div className="stat-card">
          <div className="stat-card__top">
            <span className="stat-card__label">Today's attendance</span>
            <span className="stat-card__icon">
              <ScanLine size={17} aria-hidden="true" />
            </span>
          </div>
          <div className="stat-card__value">{kpis.todayCheckIns.toLocaleString()}</div>
          <div className="stat-card__meta">
            <Activity size={13} aria-hidden="true" />
            {kpis.currentlyInGym} currently inside the gym
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-card__top">
            <span className="stat-card__label">Today's collection</span>
            <span className="stat-card__icon">
              <Wallet size={17} aria-hidden="true" />
            </span>
          </div>
          <div className="stat-card__value">{formatMoney(kpis.todayCollectionPaisa)}</div>
          <div className="stat-card__meta">
            {kpis.todayPaymentCount} {kpis.todayPaymentCount === 1 ? 'payment' : 'payments'} actually received
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-card__top">
            <span className="stat-card__label">Outstanding dues</span>
            <span className="stat-card__icon">
              <CircleAlert size={17} aria-hidden="true" />
            </span>
          </div>
          <div className="stat-card__value">{formatMoney(kpis.outstandingDuesPaisa)}</div>
          <div className="stat-card__meta">
            {kpis.outstandingMembersCount} {kpis.outstandingMembersCount === 1 ? 'member' : 'members'} with a balance
          </div>
        </div>
      </div>

      <div className="dashboard-charts">
        <Card className="chart-card">
          <CardHeader
            title="Revenue trend"
            description="Monthly collected cash compared with membership value sold."
            action={
              <span className="chart-period">
                <CalendarClock size={14} aria-hidden="true" />
                Last 6 months
              </span>
            }
          />
          {hasRevenue ? (
            <>
              <div className="chart-box">
                <ResponsiveContainer width="100%" height={260}>
                  <ComposedChart data={revenueSeries} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid stroke={colors.grid} strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: colors.tick, fontSize: 11 }} dy={8} />
                    <YAxis
                      tickLine={false}
                      axisLine={false}
                      tick={{ fill: colors.tick, fontSize: 11 }}
                      width={62}
                      tickFormatter={(value: number) => formatCompactMoney(value)}
                    />
                    <Tooltip
                      contentStyle={tooltipStyle}
                      labelStyle={{ color: colors.tick, marginBottom: 4 }}
                      formatter={(value, name) => [
                        formatMoney(Number(value)),
                        name === 'collectedPaisa' ? 'Collected cash' : 'Value sold'
                      ]}
                    />
                    <Area
                      type="monotone"
                      dataKey="collectedPaisa"
                      name="collectedPaisa"
                      stroke={colors.accent}
                      strokeWidth={2.2}
                      fill={colors.accent}
                      fillOpacity={0.12}
                      dot={false}
                      activeDot={{ r: 4, strokeWidth: 0 }}
                    />
                    <Line
                      type="monotone"
                      dataKey="billedPaisa"
                      name="billedPaisa"
                      stroke={colors.secondary}
                      strokeWidth={2}
                      strokeDasharray="5 4"
                      dot={false}
                      activeDot={{ r: 4, strokeWidth: 0 }}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
              <div className="chart-legend">
                <span>
                  <i style={{ background: colors.accent }} />
                  Cash collected
                </span>
                <span>
                  <i style={{ background: colors.secondary }} />
                  Membership value sold
                </span>
                <span className="chart-legend__note">Sales are counted when the membership is sold; cash is counted when payment is received.</span>
              </div>
            </>
          ) : (
            <EmptyState
              icon={<TrendingUp size={21} aria-hidden="true" />}
              title="No revenue activity yet"
              description="Once you sell a membership or collect a payment, this chart will show cash collected against membership value sold."
              action={
                canManageMembers ? (
                  <ButtonLink to="/members?new=1" variant="secondary" size="sm" icon={<UserPlus size={14} aria-hidden="true" />}>
                    Register first member
                  </ButtonLink>
                ) : undefined
              }
            />
          )}
        </Card>

        <Card className="chart-card">
          <CardHeader title="Membership growth" description="New members added each month." />
          {hasGrowth ? (
            <>
              <div className="chart-box">
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart data={membershipGrowth} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid stroke={colors.grid} strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: colors.tick, fontSize: 11 }} dy={8} />
                    <YAxis
                      allowDecimals={false}
                      tickLine={false}
                      axisLine={false}
                      tick={{ fill: colors.tick, fontSize: 11 }}
                      width={28}
                    />
                    <Tooltip
                      cursor={{ fill: colors.grid, fillOpacity: 0.35 }}
                      contentStyle={tooltipStyle}
                      labelStyle={{ color: colors.tick, marginBottom: 4 }}
                      formatter={(value) => [`${Number(value)} new ${Number(value) === 1 ? 'member' : 'members'}`, 'Growth']}
                    />
                    <Bar dataKey="newMembers" name="New members" fill={colors.accent} radius={[4, 4, 0, 0]} maxBarSize={36}>
                      {membershipGrowth.map((point) => (
                        <Cell key={point.month} fill={point.month === focusMonth ? colors.accent : colors.accentSoft} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="chart-legend">
                <span>
                  <i style={{ background: colors.accent }} />
                  This month
                </span>
                <span>
                  <i style={{ background: colors.accentSoft }} />
                  Earlier months
                </span>
              </div>
            </>
          ) : (
            <EmptyState
              icon={<TrendingUp size={21} aria-hidden="true" />}
              title="No membership growth yet"
              description="New members will appear here month by month once you start registering them."
              action={
                canManageMembers ? (
                  <ButtonLink to="/members?new=1" variant="secondary" size="sm" icon={<UserPlus size={14} aria-hidden="true" />}>
                    Add a member
                  </ButtonLink>
                ) : undefined
              }
            />
          )}
        </Card>
      </div>

      <div className="dashboard-bottom">
        <Card className="list-card">
          <CardHeader
            title="Upcoming expiries"
            description="Memberships ending within your reminder window."
            action={
              <Link className="text-link" to="/memberships?status=active&expiring=1">
                View all <ArrowRight size={14} aria-hidden="true" />
              </Link>
            }
          />
          {upcomingExpiries.length > 0 ? (
            <ul className="expiry-list">
              {upcomingExpiries.map((item) => (
                <li key={item.subscriptionId} className="expiry-item">
                  <Link to={`/members/${item.memberId}`} className="expiry-item__main">
                    <span className="expiry-item__avatar">{item.memberName.slice(0, 1).toUpperCase()}</span>
                    <span>
                      <span className="expiry-item__name">{item.memberName}</span>
                      <span className="expiry-item__meta">
                        {item.planName} · ends {formatDisplayDate(item.endDate, 'dd MMM')}
                      </span>
                    </span>
                  </Link>
                  <div className="expiry-item__side">
                    <StatusBadge tone={item.daysLeft <= 1 ? 'danger' : item.daysLeft <= 3 ? 'warning' : 'neutral'}>
                      {item.daysLeft === 0 ? 'Today' : `${item.daysLeft}d left`}
                    </StatusBadge>
                    {item.duePaisa > 0 ? <span className="expiry-item__due">{formatMoney(item.duePaisa)} due</span> : null}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              icon={<CalendarClock size={20} aria-hidden="true" />}
              title="No memberships expiring soon"
              description="No active membership is due to expire within your reminder window."
            />
          )}
        </Card>

        <Card className="list-card">
          <CardHeader
            title="Recent payments"
            description="The latest cash received at the desk."
            action={
              <Link className="text-link" to="/payments">
                View all <ArrowRight size={14} aria-hidden="true" />
              </Link>
            }
          />
          {recentPayments.length > 0 ? (
            <ul className="payment-list">
              {recentPayments.map((payment) => {
                const Icon = PAYMENT_ICONS[payment.method];
                return (
                  <li key={payment.id} className="payment-item">
                    <span className="payment-item__icon">
                      <Icon size={16} aria-hidden="true" />
                    </span>
                    <span className="payment-item__main">
                      <Link to={`/members/${payment.memberId}`} className="payment-item__name">
                        {payment.memberName}
                      </Link>
                      <span className="payment-item__meta">
                        {paymentMethodLabel(payment.method)} · {formatShortDate(payment.paidAt)} at {formatTime(payment.paidAt)}
                      </span>
                    </span>
                    <span className="payment-item__amount">{formatMoney(payment.amountPaisa)}</span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState
              icon={<Wallet size={20} aria-hidden="true" />}
              title="No payments recorded yet"
              description="Payments collected at reception will appear here as they happen."
            />
          )}
        </Card>

        <Card className="list-card">
          <CardHeader
            title="Today's attendance"
            description="A quick look at the front desk."
            action={
              <Link className="text-link" to="/attendance">
                Open attendance <ArrowRight size={14} aria-hidden="true" />
              </Link>
            }
          />
          <div className="attendance-summary">
            <div>
              <span className="attendance-summary__number">{kpis.todayCheckIns}</span>
              <span className="attendance-summary__label">
                {kpis.todayCheckIns === 1 ? 'check-in today' : 'check-ins today'}
              </span>
            </div>
            <div className="attendance-summary__inside">
              <Activity size={15} aria-hidden="true" />
              {kpis.currentlyInGym} in the gym now
            </div>
          </div>
          {recentAttendance.length > 0 ? (
            <ul className="attendance-mini-list">
              {recentAttendance.slice(0, 4).map((record) => {
                const meta = memberStatusMeta(record.memberStatus);
                return (
                  <li key={record.id}>
                    <Link to={`/members/${record.memberId}`} className="attendance-mini">
                      <span className="attendance-mini__name">{record.memberName}</span>
                      <span className="attendance-mini__meta">
                        {formatTime(record.checkInAt)}
                        {record.checkOutAt ? ` – ${formatTime(record.checkOutAt)}` : ' · inside'}
                      </span>
                    </Link>
                    <StatusBadge tone={meta.tone} dot={false}>
                      {meta.label}
                    </StatusBadge>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="empty-inline">No check-ins recorded yet today.</div>
          )}
        </Card>
      </div>
      {error ? (
        <div className="stale-note">
          <RefreshCw size={13} aria-hidden="true" /> Showing the last loaded figures. {error}
        </div>
      ) : null}
    </>
  );
}
