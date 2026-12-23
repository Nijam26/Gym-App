import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { BadgeCheck, HandCoins, Search } from 'lucide-react';
import { hasPermission } from '@shared/permissions';
import { formatDate } from '@shared/dates';
import { formatMoney } from '@shared/money';
import type { MembershipPlan, PaymentView, SubscriptionListFilters, SubscriptionView } from '@shared/types';
import { useAsync } from '../hooks/useAsync';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { Avatar, Card, EmptyState, ErrorState, LoadingState, PageHeader, StatusBadge } from '../components/ui/Card';
import { Button, ButtonLink } from '../components/ui/Button';
import { SearchField, SelectField } from '../components/ui/Form';
import { CollectPaymentDrawer } from '../components/payments/CollectPaymentDrawer';
import { SUBSCRIPTION_STATUS_META } from '../lib/format';

type TabKey = 'all' | 'active' | 'upcoming' | 'expiring' | 'expired' | 'suspended' | 'cancelled';

const TABS: Array<{ key: TabKey; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'active', label: 'Active' },
  { key: 'upcoming', label: 'Upcoming' },
  { key: 'expiring', label: 'Expiring soon' },
  { key: 'expired', label: 'Expired' },
  { key: 'suspended', label: 'Suspended' },
  { key: 'cancelled', label: 'Cancelled' }
];

export function MembershipsPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = (() => {
    const expiring = searchParams.get('expiring') === '1';
    const status = searchParams.get('status');
    if (expiring) return 'expiring';
    return TABS.some((tab) => tab.key === status) ? (status as TabKey) : 'all';
  })();
  const [tab, setTab] = useState<TabKey>(initialTab);
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebouncedValue(query, 220);
  const [planId, setPlanId] = useState('all');
  const [collectOpen, setCollectOpen] = useState(false);
  const [payTarget, setPayTarget] = useState<SubscriptionView | null>(null);
  const payMember = useMemo(
    () =>
      payTarget
        ? { id: payTarget.memberId, fullName: payTarget.memberName, memberCode: payTarget.memberCode }
        : null,
    [payTarget]
  );

  const canManagePayments = hasPermission(user.permissions, 'payments.manage');
  const canViewPlans = hasPermission(user.permissions, 'plans.view');
  const canManageMembers = hasPermission(user.permissions, 'members.manage');
  const canManageSubscriptions = hasPermission(user.permissions, 'subscriptions.manage');

  const plansResult = useAsync<MembershipPlan[]>(
    () => (canViewPlans ? api().plans.list() : Promise.resolve([])),
    [canViewPlans]
  );
  const settingsResult = useAsync(() => api().settings.get(), []);
  const reminderDays = settingsResult.data?.reminderDays ?? 7;

  const filters: SubscriptionListFilters = useMemo(() => {
    const base: SubscriptionListFilters = {
      q: debouncedQuery || undefined,
      planId: planId === 'all' ? undefined : planId
    };
    if (tab === 'expiring') return { ...base, status: 'active', expiringWithinDays: reminderDays };
    if (tab !== 'all') return { ...base, status: tab };
    return base;
  }, [debouncedQuery, planId, tab, reminderDays]);

  const { data, loading, error, reload } = useAsync<SubscriptionView[]>(
    () => api().subscriptions.list(filters),
    [filters]
  );
  const rows = data ?? [];

  useEffect(() => {
    const next = new URLSearchParams();
    if (tab === 'expiring') next.set('expiring', '1');
    else if (tab !== 'all') next.set('status', tab);
    if (next.toString() !== searchParams.toString() && !searchParams.has('memberId')) {
      setSearchParams(next, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  function openCollect(subscription: SubscriptionView | null) {
    setPayTarget(subscription);
    setCollectOpen(true);
  }

  function handlePaid(_payment: PaymentView) {
    setCollectOpen(false);
    reload();
  }

  return (
    <>
      <PageHeader
        eyebrow="Memberships"
        title="Memberships"
        description="Every membership period sold, with its real status and outstanding balance."
        actions={
          <>
            {canManageMembers ? (
              <ButtonLink to="/members?new=1" variant="secondary">
                Add member
              </ButtonLink>
            ) : null}
            {canManagePayments ? (
              <Button variant="primary" icon={<HandCoins size={15} aria-hidden="true" />} onClick={() => openCollect(null)}>
                Collect payment
              </Button>
            ) : null}
          </>
        }
      />

      <div className="tabs" role="tablist" aria-label="Membership status">
        {TABS.map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={tab === item.key}
            className={`tab${tab === item.key ? ' tab--active' : ''}`}
            onClick={() => setTab(item.key)}
          >
            {item.label}
          </button>
        ))}
      </div>

      <Card className="table-card">
        <div className="toolbar">
          <SearchField
            value={query}
            onChange={setQuery}
            placeholder="Search by member, member ID or plan"
            ariaLabel="Search memberships"
          />
          {canViewPlans ? (
            <SelectField
              aria-label="Filter by plan"
              value={planId}
              onChange={(event) => setPlanId(event.target.value)}
            >
              <option value="all">All plans</option>
              {(plansResult.data ?? []).map((plan) => (
                <option key={plan.id} value={plan.id}>
                  {plan.name}
                </option>
              ))}
            </SelectField>
          ) : null}
        </div>

        {loading && !data ? (
          <LoadingState label="Loading memberships…" />
        ) : error && !data ? (
          <ErrorState message={error} onRetry={reload} />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={<BadgeCheck size={22} aria-hidden="true" />}
            title={tab === 'expiring' ? 'Nothing expiring in the reminder window' : 'No memberships found'}
            description={
              tab === 'expiring'
                ? `No active membership ends within the next ${reminderDays} days. You can change the reminder window in Settings.`
                : debouncedQuery || planId !== 'all'
                  ? 'No membership matches these filters. Try clearing the search or plan filter.'
                  : canManageSubscriptions
                    ? 'Open a member profile and use Start membership to sell the first membership.'
                    : 'Memberships sold by reception will appear here.'
            }
            action={
              debouncedQuery || planId !== 'all' ? (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setQuery('');
                    setPlanId('all');
                  }}
                >
                  Clear filters
                </Button>
              ) : canManageMembers ? (
                <ButtonLink to="/members?new=1" variant="secondary">
                  Go to members
                </ButtonLink>
              ) : undefined
            }
          />
        ) : (
          <>
            <div className={`table-wrap${loading ? ' table-wrap--refreshing' : ''}`}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Member</th>
                    <th>Plan</th>
                    <th>Period</th>
                    <th>Status</th>
                    <th className="num">Total</th>
                    <th className="num">Paid</th>
                    <th className="num">Balance</th>
                    <th aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((subscription) => {
                    const meta = SUBSCRIPTION_STATUS_META[subscription.status];
                    return (
                      <tr key={subscription.id}>
                        <td>
                          <Link to={`/members/${subscription.memberId}`} className="member-cell">
                            <Avatar name={subscription.memberName} size="sm" />
                            <span>
                              <span className="cell-primary">{subscription.memberName}</span>
                              <span className="cell-sub">{subscription.memberCode}</span>
                            </span>
                          </Link>
                        </td>
                        <td>
                          <span className="cell-text">{subscription.planName}</span>
                          <span className="cell-sub">{subscription.durationDays} days</span>
                        </td>
                        <td>
                          <span className="cell-text">
                            {formatDate(subscription.startDate)} — {formatDate(subscription.endDate)}
                          </span>
                          {subscription.isSuspended ? (
                            <span className="cell-sub">Reason: {subscription.suspensionReason ?? 'Not recorded'}</span>
                          ) : null}
                        </td>
                        <td>
                          <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>
                        </td>
                        <td className="num">{formatMoney(subscription.totalPayablePaisa)}</td>
                        <td className="num">{formatMoney(subscription.paidPaisa)}</td>
                        <td className={`num${subscription.duePaisa > 0 ? ' amount-due' : ''}`}>
                          {subscription.duePaisa > 0 ? formatMoney(subscription.duePaisa) : '—'}
                        </td>
                        <td className="table-cell-action">
                          {canManagePayments && subscription.duePaisa > 0 && subscription.status !== 'cancelled' ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              icon={<HandCoins size={14} aria-hidden="true" />}
                              onClick={() => openCollect(subscription)}
                            >
                              Collect
                            </Button>
                          ) : (
                            <Link
                              to={`/members/${subscription.memberId}`}
                              className="row-link"
                              aria-label={`Open ${subscription.memberName}'s profile`}
                            >
                              <Search size={16} aria-hidden="true" />
                            </Link>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="table-footer">
              <span>
                {rows.length} {rows.length === 1 ? 'membership' : 'memberships'}
                {tab === 'expiring' ? ` ending within ${reminderDays} days` : ''}
              </span>
            </div>
          </>
        )}
      </Card>

      <CollectPaymentDrawer
        open={collectOpen}
        member={payMember}
        memberLocked={Boolean(payTarget)}
        targetSubscriptionId={payTarget?.id ?? null}
        onClose={() => {
          setCollectOpen(false);
          setPayTarget(null);
        }}
        onSaved={handlePaid}
      />
    </>
  );
}
