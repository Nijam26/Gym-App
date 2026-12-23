import { useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  Camera,
  CalendarDays,
  Clock,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Play,
  ReceiptText,
  RotateCcw,
  UserRound,
  WalletCards,
  Trash2
} from 'lucide-react';
import { hasPermission } from '@shared/permissions';
import {
  daysBetween,
  formatDate,
  formatDateTime,
  formatTime,
  todayISO
} from '@shared/dates';
import { daysUntilExpiry } from '@shared/membership';
import { formatMoney } from '@shared/money';
import type { MemberDetail, PaymentView, SubscriptionView } from '@shared/types';
import { useAsync } from '../hooks/useAsync';
import { api, errorMessage } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { Avatar, Card, CardHeader, EmptyState, ErrorState, LoadingState, StatusBadge } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { ReasonDialog } from '../components/ui/ReasonDialog';
import { MemberFormDrawer } from '../components/members/MemberFormDrawer';
import { MembershipFormDrawer } from '../components/subscriptions/MembershipFormDrawer';
import { CollectPaymentDrawer } from '../components/payments/CollectPaymentDrawer';
import {
  MEMBER_STATUS_META,
  SUBSCRIPTION_STATUS_META,
  durationLabel,
  paymentMethodLabel
} from '../lib/format';
import { PAYMENT_ICONS } from '../lib/icons';

function subscriptionDetail(subscription: SubscriptionView): string {
  if (subscription.status === 'active') {
    const remaining = daysUntilExpiry(subscription.endDate);
    return remaining <= 0 ? 'Ends today' : `${remaining} ${remaining === 1 ? 'day' : 'days'} remaining`;
  }
  if (subscription.status === 'upcoming') return `Starts ${formatDate(subscription.startDate)}`;
  if (subscription.status === 'expired') {
    const overdue = Math.abs(daysBetween(todayISO(), subscription.endDate));
    return `Ended ${overdue} ${overdue === 1 ? 'day' : 'days'} ago`;
  }
  if (subscription.status === 'suspended') return 'Suspended';
  return 'Cancelled';
}

function MembershipCard({
  subscription,
  canManage,
  onSuspend,
  onCancel
}: {
  subscription: SubscriptionView | null;
  canManage: boolean;
  onSuspend: () => void;
  onCancel: () => void;
}) {
  if (!subscription) {
    return (
      <Card>
        <CardHeader title="Current membership" description="The plan that currently applies to this member." />
        <EmptyState
          icon={<CalendarDays size={21} aria-hidden="true" />}
          title="No membership on record"
          description="Register the first membership to start tracking expiry, access and dues for this member."
        />
      </Card>
    );
  }

  const meta = SUBSCRIPTION_STATUS_META[subscription.status];
  const totalDays = Math.max(1, daysBetween(subscription.startDate, subscription.endDate) + 1);
  const today = todayISO();
  let progress = 100;
  if (subscription.status === 'active') {
    const elapsed = Math.min(totalDays, Math.max(0, daysBetween(subscription.startDate, today)));
    progress = Math.round((elapsed / totalDays) * 100);
  } else if (subscription.status === 'upcoming') {
    progress = 0;
  } else if (subscription.status === 'suspended') {
    progress = Math.min(100, Math.max(0, Math.round((daysBetween(subscription.startDate, today) / totalDays) * 100)));
  }
  const canSuspend = canManage && (subscription.status === 'active' || subscription.status === 'upcoming');
  const canCancel = canManage && subscription.duePaisa === 0 && subscription.status !== 'expired';

  return (
    <Card>
      <CardHeader
        title="Current membership"
        description="The membership currently associated with this member."
        action={<StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>}
      />
      <div className="membership-card">
        <div className="membership-card__headline">
          <div>
            <div className="membership-card__plan">{subscription.planName}</div>
            <div className="membership-card__period">
              {formatDate(subscription.startDate)} — {formatDate(subscription.endDate)} · {durationLabel(subscription.durationDays)}
            </div>
          </div>
          <div className="membership-card__remaining">{subscriptionDetail(subscription)}</div>
        </div>
        <div className="membership-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress} aria-label="Membership period progress">
          <div className="membership-progress__bar" style={{ width: `${Math.min(100, Math.max(0, progress))}%` }} />
        </div>
        <div className="membership-metrics">
          <div>
            <span>Total payable</span>
            <strong>{formatMoney(subscription.totalPayablePaisa)}</strong>
          </div>
          <div>
            <span>Paid</span>
            <strong>{formatMoney(subscription.paidPaisa)}</strong>
          </div>
          <div>
            <span>Outstanding on this plan</span>
            <strong className={subscription.duePaisa > 0 ? 'amount-due' : ''}>{formatMoney(subscription.duePaisa)}</strong>
          </div>
        </div>
        {subscription.isSuspended ? (
          <div className="inline-alert inline-alert--warning">
            <AlertTriangle size={16} aria-hidden="true" />
            <div>
              <strong>Membership suspended</strong>
              <p>{subscription.suspensionReason ?? 'No reason was recorded.'}</p>
            </div>
          </div>
        ) : null}
        {subscription.status === 'upcoming' ? (
          <div className="inline-alert">
            <Clock size={16} aria-hidden="true" />
            <div>
              <strong>Starts on {formatDate(subscription.startDate)}</strong>
              <p>This period has been sold and will become active on its start date.</p>
            </div>
          </div>
        ) : null}
        {canSuspend || canCancel ? (
          <div className="membership-card__actions">
            {canSuspend ? (
              <Button variant="ghost" size="sm" icon={<Ban size={14} aria-hidden="true" />} onClick={onSuspend}>
                Suspend membership
              </Button>
            ) : null}
            {canCancel ? (
              <Button variant="danger-ghost" size="sm" icon={<Ban size={14} aria-hidden="true" />} onClick={onCancel}>
                Cancel membership
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
    </Card>
  );
}

function DetailsRow({
  icon,
  label,
  children
}: {
  icon: ReactNode;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="detail-row">
      <span className="detail-row__icon">{icon}</span>
      <span className="detail-row__label">{label}</span>
      <span className="detail-row__value">{children}</span>
    </div>
  );
}

export function MemberProfilePage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const toast = useToast();
  const [editOpen, setEditOpen] = useState(false);
  const [membershipOpen, setMembershipOpen] = useState(false);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [suspendOpen, setSuspendOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [suspendLoading, setSuspendLoading] = useState(false);
  const [cancelLoading, setCancelLoading] = useState(false);
  const [resumeLoading, setResumeLoading] = useState(false);
  const [photoLoading, setPhotoLoading] = useState(false);

  const { data, loading, error, reload, setData } = useAsync<MemberDetail>(
    () => (id ? api().members.get(id) : Promise.reject(new Error('Member was not found.'))),
    [id]
  );

  const canManageMembers = hasPermission(user.permissions, 'members.manage');
  const canManageSubscriptions = hasPermission(user.permissions, 'subscriptions.manage');
  const canManagePayments = hasPermission(user.permissions, 'payments.manage');

  if (loading && !data) {
    return (
      <>
        <Link to="/members" className="back-link">
          <ArrowLeft size={15} aria-hidden="true" /> Back to members
        </Link>
        <Card>
          <LoadingState label="Loading member profile…" />
        </Card>
      </>
    );
  }

  if (error && !data) {
    return (
      <>
        <Link to="/members" className="back-link">
          <ArrowLeft size={15} aria-hidden="true" /> Back to members
        </Link>
        <Card>
          <ErrorState message={error} onRetry={reload} />
        </Card>
      </>
    );
  }

  if (!data) return null;

  const current = data.currentSubscription;
  const currentMeta = MEMBER_STATUS_META[data.status];
  const nonCancelled = data.subscriptions.filter((subscription) => subscription.status !== 'cancelled');
  const renewalBase =
    [...nonCancelled].sort((a, b) => b.endDate.localeCompare(a.endDate))[0] ?? null;
  const renewalIsContinuation =
    renewalBase !== null && (renewalBase.status === 'active' || renewalBase.status === 'upcoming');
  const isSuspended = current?.status === 'suspended' || data.status === 'suspended';
  const hasDues = data.outstandingPaisa > 0;
  const showResume = isSuspended && canManageSubscriptions;
  const showMembershipAction = !isSuspended && canManageSubscriptions;
  const showCollect = canManagePayments && hasDues;
  const membershipActionLabel = renewalIsContinuation ? 'Renew membership' : 'Start membership';

  async function resumeMembership() {
    if (!current) return;
    setResumeLoading(true);
    try {
      await api().subscriptions.resume(current.id);
      toast.success(`${current.planName} membership was resumed.`);
      reload();
    } catch (resumeError) {
      toast.error(errorMessage(resumeError));
    } finally {
      setResumeLoading(false);
    }
  }

  async function choosePhoto() {
    if (!data) return;
    setPhotoLoading(true);
    try {
      const updated = await api().members.choosePhoto(data.id);
      if (updated) {
        setData(updated);
        toast.success('Profile photo was updated.');
      }
    } catch (photoError) {
      toast.error(errorMessage(photoError));
    } finally {
      setPhotoLoading(false);
    }
  }

  async function removePhoto() {
    if (!data) return;
    setPhotoLoading(true);
    try {
      const updated = await api().members.removePhoto(data.id);
      setData(updated);
      toast.success('Profile photo was removed.');
    } catch (photoError) {
      toast.error(errorMessage(photoError));
    } finally {
      setPhotoLoading(false);
    }
  }

  async function suspendMembership(reason: string) {
    if (!current) return;
    setSuspendLoading(true);
    try {
      await api().subscriptions.suspend({ subscriptionId: current.id, reason });
      toast.success(`${current.planName} membership was suspended.`);
      setSuspendOpen(false);
      reload();
    } catch (suspendError) {
      toast.error(errorMessage(suspendError));
    } finally {
      setSuspendLoading(false);
    }
  }

  async function cancelMembership(reason: string) {
    if (!current) return;
    setCancelLoading(true);
    try {
      await api().subscriptions.cancel({ subscriptionId: current.id, reason });
      toast.success(`${current.planName} membership was cancelled and kept in history.`);
      setCancelOpen(false);
      reload();
    } catch (cancelError) {
      toast.error(errorMessage(cancelError));
    } finally {
      setCancelLoading(false);
    }
  }

  function handlePaymentSaved(_payment: PaymentView) {
    setPaymentOpen(false);
    reload();
  }

  function handleMembershipSaved(_subscription: SubscriptionView) {
    setMembershipOpen(false);
    reload();
  }

  const upcoming = data.subscriptions.find(
    (subscription) => subscription.status === 'upcoming' && subscription.id !== current?.id
  );

  return (
    <>
      <Link to="/members" className="back-link">
        <ArrowLeft size={15} aria-hidden="true" /> Back to members
      </Link>

      <section className="profile-hero card">
        <div className="profile-hero__identity">
          <div className="profile-avatar-wrap">
            {data.photoDataUrl ? (
              <img className="profile-photo" src={data.photoDataUrl} alt={`${data.fullName} profile`} />
            ) : (
              <Avatar name={data.fullName} size="xl" />
            )}
            {canManageMembers ? (
              <button
                type="button"
                className="profile-avatar-edit"
                onClick={choosePhoto}
                disabled={photoLoading}
                aria-label={data.photoDataUrl ? 'Change member photo' : 'Add member photo'}
                title={data.photoDataUrl ? 'Change member photo' : 'Add member photo'}
              >
                <Camera size={14} aria-hidden="true" />
              </button>
            ) : null}
          </div>
          <div className="profile-hero__text">
            <div className="page-header__eyebrow">Member profile</div>
            <h1 className="profile-hero__name">{data.fullName}</h1>
            <div className="profile-hero__meta">
              <StatusBadge tone={currentMeta.tone}>{currentMeta.label}</StatusBadge>
              <span>{data.memberCode}</span>
              {data.phone ? (
                <span className="profile-hero__contact">
                  <Phone size={13} aria-hidden="true" /> {data.phone}
                </span>
              ) : null}
              {data.email ? (
                <span className="profile-hero__contact">
                  <Mail size={13} aria-hidden="true" /> {data.email}
                </span>
              ) : null}
              <span>Joined {formatDate(data.joinedAt)}</span>
            </div>
            <div className="profile-hero__balance">
              {hasDues ? (
                <>
                  <span>Outstanding balance</span>
                  <strong className="amount-due">{formatMoney(data.outstandingPaisa)}</strong>
                </>
              ) : (
                <>
                  <span>Membership balance</span>
                  <strong className="amount-settled">All settled</strong>
                </>
              )}
              <span className="profile-hero__balance-divider" aria-hidden="true" />
              <span>Lifetime paid</span>
              <strong>{formatMoney(data.totalPaidPaisa)}</strong>
            </div>
          </div>
        </div>
        <div className="profile-hero__actions">
          {canManageMembers && data.photoDataUrl ? (
            <Button
              variant="ghost"
              icon={<Trash2 size={14} aria-hidden="true" />}
              loading={photoLoading}
              onClick={removePhoto}
            >
              Remove photo
            </Button>
          ) : null}
          {canManageMembers ? (
            <Button variant="secondary" icon={<Pencil size={15} aria-hidden="true" />} onClick={() => setEditOpen(true)}>
              Edit
            </Button>
          ) : null}
          {showResume ? (
            <Button
              variant={showCollect ? 'secondary' : 'primary'}
              loading={resumeLoading}
              icon={<Play size={15} aria-hidden="true" />}
              onClick={resumeMembership}
            >
              Resume membership
            </Button>
          ) : null}
          {showMembershipAction ? (
            <Button
              variant={showCollect ? 'secondary' : 'primary'}
              icon={<RotateCcw size={15} aria-hidden="true" />}
              onClick={() => setMembershipOpen(true)}
            >
              {membershipActionLabel}
            </Button>
          ) : null}
          {showCollect ? (
            <Button
              variant="primary"
              icon={<WalletCards size={15} aria-hidden="true" />}
              onClick={() => setPaymentOpen(true)}
            >
              Collect payment
            </Button>
          ) : null}
        </div>
      </section>

      <div className="profile-layout">
        <div className="profile-main">
          <MembershipCard
            subscription={current}
            canManage={canManageSubscriptions}
            onSuspend={() => setSuspendOpen(true)}
            onCancel={() => setCancelOpen(true)}
          />
          {upcoming ? (
            <div className="upcoming-membership card">
              <div className="upcoming-membership__icon">
                <Clock size={18} aria-hidden="true" />
              </div>
              <div>
                <strong>Next membership: {upcoming.planName}</strong>
                <p>
                  {formatDate(upcoming.startDate)} — {formatDate(upcoming.endDate)}
                  {upcoming.duePaisa > 0 ? ` · ${formatMoney(upcoming.duePaisa)} due` : ' · Paid'}
                </p>
              </div>
              <StatusBadge tone="info">Upcoming</StatusBadge>
            </div>
          ) : null}

          <Card className="table-card">
            <CardHeader
              title="Payment history"
              description="Every payment received from this member."
              action={
                showCollect ? (
                  <Button variant="ghost" size="sm" icon={<WalletCards size={14} aria-hidden="true" />} onClick={() => setPaymentOpen(true)}>
                    Collect payment
                  </Button>
                ) : undefined
              }
            />
            {data.payments.length === 0 ? (
              <EmptyState
                icon={<ReceiptText size={20} aria-hidden="true" />}
                title="No payments recorded"
                description="Payments will appear here once you collect a membership fee or an outstanding balance."
              />
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Receipt</th>
                      <th>Date</th>
                      <th>Applied to</th>
                      <th>Method</th>
                      <th className="num">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.payments.map((payment) => {
                      const Icon = PAYMENT_ICONS[payment.method];
                      const plans = Array.from(new Set(payment.allocations.map((allocation) => allocation.planName))).join(', ');
                      return (
                        <tr key={payment.id}>
                          <td>
                            <span className="cell-primary cell-mono">{payment.receiptNumber}</span>
                            {payment.referenceNumber ? <span className="cell-sub">Ref {payment.referenceNumber}</span> : null}
                          </td>
                          <td>{formatDateTime(payment.paidAt)}</td>
                          <td>{plans || 'Membership'}</td>
                          <td>
                            <span className="method-cell">
                              <Icon size={14} aria-hidden="true" />
                              {paymentMethodLabel(payment.method)}
                            </span>
                          </td>
                          <td className="num cell-primary">{formatMoney(payment.amountPaisa)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          {data.subscriptions.length > 0 ? (
            <Card className="table-card">
              <CardHeader
                title="Membership history"
                description="Previous periods are preserved. Nothing is overwritten."
              />
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Plan</th>
                      <th>Period</th>
                      <th>Status</th>
                      <th className="num">Total</th>
                      <th className="num">Paid</th>
                      <th className="num">Balance</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...data.subscriptions]
                      .sort((a, b) => b.startDate.localeCompare(a.startDate))
                      .map((subscription) => {
                        const meta = SUBSCRIPTION_STATUS_META[subscription.status];
                        return (
                          <tr key={subscription.id}>
                            <td>
                              <span className="cell-primary">{subscription.planName}</span>
                              {subscription.id === current?.id ? <span className="cell-sub">Current</span> : null}
                            </td>
                            <td>
                              {formatDate(subscription.startDate)} — {formatDate(subscription.endDate)}
                            </td>
                            <td>
                              <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>
                            </td>
                            <td className="num">{formatMoney(subscription.totalPayablePaisa)}</td>
                            <td className="num">{formatMoney(subscription.paidPaisa)}</td>
                            <td className={`num${subscription.duePaisa > 0 ? ' amount-due' : ''}`}>
                              {subscription.duePaisa > 0 ? formatMoney(subscription.duePaisa) : '—'}
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            </Card>
          ) : null}
        </div>

        <aside className="profile-side">
          <Card>
            <CardHeader title="Member details" description="Contact and emergency information." />
            <div className="detail-list">
              <DetailsRow icon={<Phone size={14} aria-hidden="true" />} label="Phone">
                {data.phone}
              </DetailsRow>
              <DetailsRow icon={<Mail size={14} aria-hidden="true" />} label="Email">
                {data.email ?? <span className="detail-value--muted">Not provided</span>}
              </DetailsRow>
              <DetailsRow icon={<UserRound size={14} aria-hidden="true" />} label="Date of birth">
                {data.dateOfBirth ? formatDate(data.dateOfBirth) : <span className="detail-value--muted">Not provided</span>}
              </DetailsRow>
              <DetailsRow icon={<UserRound size={14} aria-hidden="true" />} label="Gender">
                {data.gender ? data.gender.charAt(0).toUpperCase() + data.gender.slice(1) : <span className="detail-value--muted">Not provided</span>}
              </DetailsRow>
              <DetailsRow icon={<MapPin size={14} aria-hidden="true" />} label="Address">
                {data.address ?? <span className="detail-value--muted">Not provided</span>}
              </DetailsRow>
              <DetailsRow icon={<UserRound size={14} aria-hidden="true" />} label="Emergency contact">
                {data.emergencyContactName ? (
                  <>
                    {data.emergencyContactName}
                    {data.emergencyContactPhone ? (
                      <span className="detail-value__sub">{data.emergencyContactPhone}</span>
                    ) : null}
                  </>
                ) : (
                  <span className="detail-value--muted">Not provided</span>
                )}
              </DetailsRow>
            </div>
            {data.notes ? (
              <div className="member-notes">
                <span className="member-notes__label">Internal notes</span>
                <p>{data.notes}</p>
              </div>
            ) : null}
          </Card>

          <Card>
            <CardHeader
              title="Attendance"
              description="Check-ins recorded at the front desk."
              action={
                <Link to="/attendance" className="text-link">
                  Open
                </Link>
              }
            />
            {data.attendance.length === 0 ? (
              <EmptyState
                icon={<Clock size={20} aria-hidden="true" />}
                title="No visits recorded"
                description="Check-ins for this member will appear here."
              />
            ) : (
              <ul className="visit-list">
                {data.attendance.slice(0, 8).map((record) => (
                  <li key={record.id} className="visit-item">
                    <span className="visit-item__date">{formatDate(record.date, 'EEE, dd MMM')}</span>
                    <span className="visit-item__time">
                      {formatTime(record.checkInAt)}
                      {record.checkOutAt ? ` – ${formatTime(record.checkOutAt)}` : ' · no check-out'}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {data.attendance.length > 8 ? (
              <div className="card__footnote">Showing the latest 8 of {data.attendance.length} visits.</div>
            ) : null}
          </Card>
        </aside>
      </div>

      {data.subscriptions.length > 0 && renewalBase && renewalBase.status === 'suspended' && canManageSubscriptions ? (
        <div className="profile-footnote">Resolve the suspension before starting another membership.</div>
      ) : null}

      <MemberFormDrawer
        open={editOpen}
        member={data}
        onClose={() => setEditOpen(false)}
        onSaved={(saved) => {
          setEditOpen(false);
          setData(saved);
        }}
      />
      <MembershipFormDrawer
        open={membershipOpen}
        memberId={data.id}
        memberName={data.fullName}
        currentSubscription={renewalBase}
        preferredPlanId={renewalBase?.planId ?? current?.planId}
        onClose={() => setMembershipOpen(false)}
        onSaved={handleMembershipSaved}
      />
      <CollectPaymentDrawer
        open={paymentOpen}
        member={data}
        memberLocked
        targetSubscriptionId={current?.id}
        onClose={() => setPaymentOpen(false)}
        onSaved={handlePaymentSaved}
      />
      <ReasonDialog
        open={suspendOpen}
        title="Suspend membership"
        description="The member will be shown as suspended, not expired. Their end date stays unchanged until you resume."
        label="Reason for suspension"
        confirmLabel="Suspend membership"
        tone="danger"
        loading={suspendLoading}
        onCancel={() => setSuspendOpen(false)}
        onConfirm={suspendMembership}
      />
      <ReasonDialog
        open={cancelOpen}
        title="Cancel membership"
        description="Cancelling closes this period permanently but keeps it in history. Only memberships with no outstanding balance can be cancelled."
        label="Reason for cancellation"
        confirmLabel="Cancel membership"
        tone="danger"
        loading={cancelLoading}
        onCancel={() => setCancelOpen(false)}
        onConfirm={cancelMembership}
      />
    </>
  );
}
