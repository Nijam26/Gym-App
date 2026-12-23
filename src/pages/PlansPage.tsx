import { useState } from 'react';
import { CircleCheckBig, Clock, Layers3, Pencil, Plus, UsersRound } from 'lucide-react';
import { hasPermission } from '@shared/permissions';
import { formatMoney } from '@shared/money';
import type { MembershipPlan } from '@shared/types';
import { useAsync } from '../hooks/useAsync';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { Card, ErrorState, LoadingState, PageHeader, StatusBadge } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { PlanFormDrawer } from '../components/plans/PlanFormDrawer';
import { durationLabel } from '../lib/format';

export function PlansPage() {
  const { user } = useAuth();
  const canManage = hasPermission(user.permissions, 'plans.manage');
  const [editing, setEditing] = useState<MembershipPlan | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const { data, loading, error, reload } = useAsync<MembershipPlan[]>(() => api().plans.list(), []);
  const plans = data ?? [];
  const activePlans = plans.filter((plan) => plan.isActive);
  const inactivePlans = plans.filter((plan) => !plan.isActive);

  function openCreate() {
    setEditing(null);
    setDrawerOpen(true);
  }

  function openEdit(plan: MembershipPlan) {
    setEditing(plan);
    setDrawerOpen(true);
  }

  return (
    <>
      <PageHeader
        eyebrow="Memberships"
        title="Membership plans"
        description="The products reception can sell. Durations, prices, registration fees and availability live here."
        actions={
          canManage ? (
            <Button variant="primary" icon={<Plus size={15} aria-hidden="true" />} onClick={openCreate}>
              New plan
            </Button>
          ) : undefined
        }
      />

      {loading && !data ? (
        <Card>
          <LoadingState label="Loading membership plans…" />
        </Card>
      ) : error && !data ? (
        <Card>
          <ErrorState message={error} onRetry={reload} />
        </Card>
      ) : plans.length === 0 ? (
        <Card>
          <div className="empty-state">
            <div className="empty-state__icon">
              <Layers3 size={21} aria-hidden="true" />
            </div>
            <h3 className="empty-state__title">No membership plans yet</h3>
            <p className="empty-state__desc">
              Create your first plan so reception can sell memberships. A monthly plan is a good place to start.
            </p>
            {canManage ? (
              <div className="empty-state__action">
                <Button variant="primary" icon={<Plus size={15} aria-hidden="true" />} onClick={openCreate}>
                  Create first plan
                </Button>
              </div>
            ) : null}
          </div>
        </Card>
      ) : (
        <>
          {activePlans.length > 0 ? (
            <div className="plan-grid">
              {activePlans.map((plan) => (
                <PlanCard key={plan.id} plan={plan} canManage={canManage} onEdit={() => openEdit(plan)} />
              ))}
            </div>
          ) : (
            <Card>
              <div className="empty-inline">
                Every plan is currently inactive. Activate a plan before selling memberships.
              </div>
            </Card>
          )}
          {inactivePlans.length > 0 ? (
            <>
              <h2 className="section-heading">Inactive plans</h2>
              <div className="plan-grid">
                {inactivePlans.map((plan) => (
                  <PlanCard key={plan.id} plan={plan} canManage={canManage} onEdit={() => openEdit(plan)} />
                ))}
              </div>
            </>
          ) : null}
        </>
      )}

      <PlanFormDrawer
        open={drawerOpen}
        plan={editing}
        onClose={() => setDrawerOpen(false)}
        onSaved={() => {
          setDrawerOpen(false);
          reload();
        }}
      />
    </>
  );
}

function PlanCard({
  plan,
  canManage,
  onEdit
}: {
  plan: MembershipPlan;
  canManage: boolean;
  onEdit: () => void;
}) {
  return (
    <article className={`plan-card card${plan.isActive ? '' : ' plan-card--inactive'}`}>
      <div className="plan-card__top">
        <div>
          <h2 className="plan-card__name">{plan.name}</h2>
          <div className="plan-card__duration">
            <Clock size={13} aria-hidden="true" /> {durationLabel(plan.durationDays)}
          </div>
        </div>
        <StatusBadge tone={plan.isActive ? 'success' : 'neutral'}>{plan.isActive ? 'Active' : 'Inactive'}</StatusBadge>
      </div>
      <div className="plan-card__price">
        <span className="plan-card__amount">{formatMoney(plan.pricePaisa)}</span>
        {plan.registrationFeePaisa > 0 ? (
          <span className="plan-card__fee">+ {formatMoney(plan.registrationFeePaisa)} registration</span>
        ) : (
          <span className="plan-card__fee">No registration fee</span>
        )}
      </div>
      {plan.description ? <p className="plan-card__desc">{plan.description}</p> : null}
      <div className="plan-card__footer">
        <span className="plan-card__usage">
          {plan.isActive ? <CircleCheckBig size={13} aria-hidden="true" /> : null}
          {plan.activeSubscriptions ?? 0} active {plan.activeSubscriptions === 1 ? 'membership' : 'memberships'}
        </span>
        {canManage ? (
          <Button variant="ghost" size="sm" icon={<Pencil size={13} aria-hidden="true" />} onClick={onEdit}>
            Edit plan
          </Button>
        ) : null}
      </div>
    </article>
  );
}
