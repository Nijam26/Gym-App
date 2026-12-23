import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, HandCoins, Pencil, Plus, UserCog, UserPlus, UsersRound, X } from 'lucide-react';
import { hasPermission } from '@shared/permissions';
import { WEEKDAYS } from '@shared/constants';
import { formatDate, formatDateTime } from '@shared/dates';
import { formatMoney } from '@shared/money';
import type { MemberListRow, SalaryPayment, StaffMember, TrainerSalaryPayment, TrainerView } from '@shared/types';
import { useAsync } from '../hooks/useAsync';
import { api, errorMessage } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { Avatar, Card, CardHeader, EmptyState, ErrorState, LoadingState, PageHeader, StatusBadge } from '../components/ui/Card';
import { Button, IconButton } from '../components/ui/Button';
import { Drawer } from '../components/ui/Overlay';
import { MemberPicker } from '../components/ui/MemberPicker';
import { TrainerFormDrawer } from '../components/staff/TrainerFormDrawer';
import { StaffFormDrawer } from '../components/staff/StaffFormDrawer';
import { SalaryFormDrawer } from '../components/staff/SalaryFormDrawer';
import { TrainerSalaryFormDrawer } from '../components/staff/TrainerSalaryFormDrawer';
import { paymentMethodLabel } from '../lib/format';

type TabKey = 'trainers' | 'staff';

export function StaffPage() {
  const { user } = useAuth();
  const toast = useToast();
  const canViewTrainers = hasPermission(user.permissions, 'trainers.view');
  const canManageTrainers = hasPermission(user.permissions, 'trainers.manage');
  const canViewStaff = hasPermission(user.permissions, 'staff.view');
  const canManageStaff = hasPermission(user.permissions, 'staff.manage');
  const [tab, setTab] = useState<TabKey>(canViewTrainers ? 'trainers' : 'staff');
  const [trainerDrawerOpen, setTrainerDrawerOpen] = useState(false);
  const [editingTrainer, setEditingTrainer] = useState<TrainerView | null>(null);
  const [staffDrawerOpen, setStaffDrawerOpen] = useState(false);
  const [editingStaff, setEditingStaff] = useState<StaffMember | null>(null);
  const [salaryDrawerOpen, setSalaryDrawerOpen] = useState(false);
  const [salaryStaff, setSalaryStaff] = useState<StaffMember | null>(null);
  const [trainerSalaryDrawerOpen, setTrainerSalaryDrawerOpen] = useState(false);
  const [trainerSalaryTrainer, setTrainerSalaryTrainer] = useState<TrainerView | null>(null);
  const [assignTrainer, setAssignTrainer] = useState<TrainerView | null>(null);
  const [assignMember, setAssignMember] = useState<MemberListRow | null>(null);
  const [assignLoading, setAssignLoading] = useState(false);

  const trainers = useAsync<TrainerView[]>(() => (canViewTrainers ? api().trainers.list() : Promise.resolve([])), [canViewTrainers]);
  const staff = useAsync<StaffMember[]>(() => (canViewStaff ? api().staff.list() : Promise.resolve([])), [canViewStaff]);
  const salaries = useAsync<SalaryPayment[]>(
    () => (canViewStaff ? api().staff.salaries().catch(() => []) : Promise.resolve([])),
    [canViewStaff]
  );
  const trainerSalaries = useAsync<TrainerSalaryPayment[]>(
    () => (canViewTrainers ? api().trainers.salaries().catch(() => []) : Promise.resolve([])),
    [canViewTrainers]
  );

  useEffect(() => {
    if (tab === 'trainers' && !canViewTrainers) setTab('staff');
    if (tab === 'staff' && !canViewStaff) setTab('trainers');
  }, [tab, canViewTrainers, canViewStaff]);

  const activeStaff = useMemo(() => (staff.data ?? []).filter((item) => item.status === 'active'), [staff.data]);

  async function assignMemberToTrainer() {
    if (!assignTrainer || !assignMember) return;
    setAssignLoading(true);
    try {
      await api().trainers.assign(assignTrainer.id, assignMember.id);
      toast.success(`${assignMember.fullName} was assigned to ${assignTrainer.fullName}.`);
      setAssignTrainer(null);
      setAssignMember(null);
      trainers.reload();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setAssignLoading(false);
    }
  }

  async function unassignMember(assignmentId: string, memberName: string, trainerName: string) {
    try {
      await api().trainers.unassign(assignmentId);
      toast.success(`${memberName} was removed from ${trainerName}.`);
      trainers.reload();
    } catch (error) {
      toast.error(errorMessage(error));
    }
  }

  const tabs: Array<{ key: TabKey; label: string; count?: number }> = [];
  if (canViewTrainers) tabs.push({ key: 'trainers', label: 'Trainers', count: trainers.data?.length });
  if (canViewStaff) tabs.push({ key: 'staff', label: 'Staff', count: staff.data?.length });

  return (
    <>
      <PageHeader
        eyebrow="People"
        title="Trainers & staff"
        description="Trainer profiles, weekly schedules, member assignments and salaries, plus staff records and payroll."
        actions={
          tab === 'trainers' && canManageTrainers ? (
            <Button
              variant="primary"
              icon={<Plus size={15} aria-hidden="true" />}
              onClick={() => {
                setEditingTrainer(null);
                setTrainerDrawerOpen(true);
              }}
            >
              Add trainer
            </Button>
          ) : tab === 'staff' && canManageStaff ? (
            <Button
              variant="primary"
              icon={<Plus size={15} aria-hidden="true" />}
              onClick={() => {
                setEditingStaff(null);
                setStaffDrawerOpen(true);
              }}
            >
              Add staff
            </Button>
          ) : undefined
        }
      />

      {tabs.length > 1 ? (
        <div className="tabs" role="tablist" aria-label="People sections">
          {tabs.map((item) => (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={tab === item.key}
              className={`tab${tab === item.key ? ' tab--active' : ''}`}
              onClick={() => setTab(item.key)}
            >
              {item.label}
              {item.count !== undefined ? <span className="tab__count">{item.count}</span> : null}
            </button>
          ))}
        </div>
      ) : null}

      {tab === 'trainers' && canViewTrainers ? (
        <>
          {trainers.loading && !trainers.data ? (
            <Card>
              <LoadingState label="Loading trainers…" />
            </Card>
          ) : trainers.error && !trainers.data ? (
            <Card>
              <ErrorState message={trainers.error} onRetry={trainers.reload} />
            </Card>
          ) : (trainers.data ?? []).length === 0 ? (
            <Card>
              <EmptyState
                icon={<UserCog size={22} aria-hidden="true" />}
                title="No trainers yet"
                description="Add personal trainers and their weekly availability so you can assign members to them."
                action={
                  canManageTrainers ? (
                    <Button
                      variant="primary"
                      icon={<Plus size={15} aria-hidden="true" />}
                      onClick={() => {
                        setEditingTrainer(null);
                        setTrainerDrawerOpen(true);
                      }}
                    >
                      Add first trainer
                    </Button>
                  ) : undefined
                }
              />
            </Card>
          ) : (
            <div className="trainer-grid">
              {(trainers.data ?? []).map((trainer) => (
                <article key={trainer.id} className={`trainer-card card${trainer.status === 'inactive' ? ' trainer-card--inactive' : ''}`}>
                  <div className="trainer-card__top">
                    <Avatar name={trainer.fullName} size="lg" />
                    <div className="trainer-card__identity">
                      <h2 className="trainer-card__name">{trainer.fullName}</h2>
                      <p className="trainer-card__spec">{trainer.specialization}</p>
                      <div className="trainer-card__contact">
                        {trainer.phone}
                        {trainer.email ? ` · ${trainer.email}` : ''}
                      </div>
                      <div className="trainer-card__salary">
                        <span>Monthly salary</span>
                        <strong>{formatMoney(trainer.salaryPaisa)}</strong>
                      </div>
                    </div>
                    <StatusBadge tone={trainer.status === 'active' ? 'success' : 'neutral'}>
                      {trainer.status === 'active' ? 'Active' : 'Inactive'}
                    </StatusBadge>
                  </div>

                  <div className="trainer-card__section">
                    <span className="trainer-card__label">
                      <CalendarDays size={13} aria-hidden="true" /> Weekly schedule
                    </span>
                    {trainer.schedules.length === 0 ? (
                      <p className="trainer-card__empty">No schedule set.</p>
                    ) : (
                      <ul className="trainer-schedule">
                        {[...trainer.schedules]
                          .sort((a, b) => a.dayOfWeek - b.dayOfWeek)
                          .map((schedule) => (
                            <li key={schedule.id}>
                              <span>{WEEKDAYS[schedule.dayOfWeek]?.label ?? 'Day'}</span>
                              <strong>
                                {schedule.startTime} – {schedule.endTime}
                              </strong>
                            </li>
                          ))}
                      </ul>
                    )}
                  </div>

                  <div className="trainer-card__section">
                    <span className="trainer-card__label">
                      <UsersRound size={13} aria-hidden="true" /> Assigned members ({trainer.assignedMembers.length})
                    </span>
                    {trainer.assignedMembers.length === 0 ? (
                      <p className="trainer-card__empty">No members assigned.</p>
                    ) : (
                      <ul className="trainer-assignments">
                        {trainer.assignedMembers.map((assignment) => (
                          <li key={assignment.assignmentId}>
                            <Link to={`/members/${assignment.memberId}`} className="trainer-assignments__name">
                              {assignment.memberName}
                              <span>{assignment.memberCode}</span>
                            </Link>
                            {canManageTrainers ? (
                              <IconButton
                                label={`Remove ${assignment.memberName} from ${trainer.fullName}`}
                                tone="danger"
                                onClick={() => unassignMember(assignment.assignmentId, assignment.memberName, trainer.fullName)}
                              >
                                <X size={14} aria-hidden="true" />
                              </IconButton>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  {canManageTrainers ? (
                    <div className="trainer-card__actions">
                      <Button
                        variant="secondary"
                        size="sm"
                        icon={<UserPlus size={14} aria-hidden="true" />}
                        disabled={trainer.status !== 'active'}
                        onClick={() => {
                          setAssignMember(null);
                          setAssignTrainer(trainer);
                        }}
                      >
                        Assign member
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        icon={<HandCoins size={14} aria-hidden="true" />}
                        disabled={trainer.status !== 'active'}
                        onClick={() => {
                          setTrainerSalaryTrainer(trainer);
                          setTrainerSalaryDrawerOpen(true);
                        }}
                      >
                        Pay salary
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        icon={<Pencil size={13} aria-hidden="true" />}
                        onClick={() => {
                          setEditingTrainer(trainer);
                          setTrainerDrawerOpen(true);
                        }}
                      >
                        Edit
                      </Button>
                    </div>
                  ) : null}
                </article>
              ))}
            </div>
          )}

          <Card className="table-card staff-salary-card">
            <CardHeader
              title="Trainer salary payments"
              description="Each payment creates a matching Trainer Salaries expense. A trainer's month can only be paid once."
            />
            {trainerSalaries.loading && !trainerSalaries.data ? (
              <LoadingState label="Loading trainer salary records…" />
            ) : (trainerSalaries.data ?? []).length === 0 ? (
              <div className="empty-inline">No trainer salaries have been paid yet.</div>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Trainer</th>
                      <th>Month</th>
                      <th>Paid at</th>
                      <th>Method</th>
                      <th className="num">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(trainerSalaries.data ?? []).slice(0, 25).map((payment) => (
                      <tr key={payment.id}>
                        <td>
                          <span className="cell-primary">{payment.trainerName}</span>
                          <span className="cell-sub">Recorded by {payment.createdByName}</span>
                        </td>
                        <td>{payment.period}</td>
                        <td>{formatDateTime(payment.paidAt)}</td>
                        <td>{paymentMethodLabel(payment.method)}</td>
                        <td className="num cell-primary">{formatMoney(payment.amountPaisa)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      ) : null}

      {tab === 'staff' && canViewStaff ? (
        <>
          <Card className="table-card">
            {staff.loading && !staff.data ? (
              <LoadingState label="Loading staff…" />
            ) : staff.error && !staff.data ? (
              <ErrorState message={staff.error} onRetry={staff.reload} />
            ) : (staff.data ?? []).length === 0 ? (
              <EmptyState
                icon={<UserCog size={22} aria-hidden="true" />}
                title="No staff members yet"
                description="Record receptionists, cleaners, managers and other non-trainer staff here. Salaries are tracked as expenses."
                action={
                  canManageStaff ? (
                    <Button
                      variant="primary"
                      icon={<Plus size={15} aria-hidden="true" />}
                      onClick={() => {
                        setEditingStaff(null);
                        setStaffDrawerOpen(true);
                      }}
                    >
                      Add first staff member
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <>
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Staff member</th>
                        <th>Phone</th>
                        <th>Hire date</th>
                        <th className="num">Monthly salary</th>
                        <th>Status</th>
                        <th aria-label="Actions" />
                      </tr>
                    </thead>
                    <tbody>
                      {(staff.data ?? []).map((member) => (
                        <tr key={member.id}>
                          <td>
                            <span className="member-cell">
                              <Avatar name={member.fullName} size="sm" />
                              <span>
                                <span className="cell-primary">{member.fullName}</span>
                                <span className="cell-sub">{member.position}</span>
                              </span>
                            </span>
                          </td>
                          <td>{member.phone}</td>
                          <td>{formatDate(member.hireDate)}</td>
                          <td className="num cell-primary">{formatMoney(member.salaryPaisa)}</td>
                          <td>
                            <StatusBadge tone={member.status === 'active' ? 'success' : 'neutral'}>
                              {member.status === 'active' ? 'Active' : 'Inactive'}
                            </StatusBadge>
                          </td>
                          <td className="table-cell-action">
                            {canManageStaff ? (
                              <div className="row-actions">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  icon={<HandCoins size={14} aria-hidden="true" />}
                                  disabled={member.status !== 'active'}
                                  onClick={() => {
                                    setSalaryStaff(member);
                                    setSalaryDrawerOpen(true);
                                  }}
                                >
                                  Pay salary
                                </Button>
                                <IconButton
                                  label={`Edit ${member.fullName}`}
                                  onClick={() => {
                                    setEditingStaff(member);
                                    setStaffDrawerOpen(true);
                                  }}
                                >
                                  <Pencil size={14} aria-hidden="true" />
                                </IconButton>
                              </div>
                            ) : null}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="table-footer">
                  <span>
                    {(staff.data ?? []).length} {(staff.data ?? []).length === 1 ? 'staff member' : 'staff members'} ·{' '}
                    {activeStaff.length} active
                  </span>
                </div>
              </>
            )}
          </Card>

          <Card className="table-card staff-salary-card">
            <CardHeader
              title="Salary payments"
              description="Each payment creates a matching staff salary expense. A staff member's month can only be paid once."
            />
            {salaries.loading && !salaries.data ? (
              <LoadingState label="Loading salary records…" />
            ) : (salaries.data ?? []).length === 0 ? (
              <div className="empty-inline">No salaries have been paid yet.</div>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Staff</th>
                      <th>Month</th>
                      <th>Paid at</th>
                      <th>Method</th>
                      <th className="num">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(salaries.data ?? []).slice(0, 25).map((payment) => (
                      <tr key={payment.id}>
                        <td>
                          <span className="cell-primary">{payment.staffName}</span>
                          <span className="cell-sub">Recorded by {payment.createdByName}</span>
                        </td>
                        <td>{payment.period}</td>
                        <td>{formatDateTime(payment.paidAt)}</td>
                        <td>{paymentMethodLabel(payment.method)}</td>
                        <td className="num cell-primary">{formatMoney(payment.amountPaisa)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      ) : null}

      <TrainerFormDrawer
        open={trainerDrawerOpen}
        trainer={editingTrainer}
        onClose={() => setTrainerDrawerOpen(false)}
        onSaved={() => {
          setTrainerDrawerOpen(false);
          trainers.reload();
        }}
      />
      <StaffFormDrawer
        open={staffDrawerOpen}
        staff={editingStaff}
        onClose={() => setStaffDrawerOpen(false)}
        onSaved={() => {
          setStaffDrawerOpen(false);
          staff.reload();
        }}
      />
      <SalaryFormDrawer
        open={salaryDrawerOpen}
        staff={salaryStaff}
        staffList={staff.data ?? []}
        onClose={() => setSalaryDrawerOpen(false)}
        onSaved={() => {
          setSalaryDrawerOpen(false);
          salaries.reload();
        }}
      />
      <TrainerSalaryFormDrawer
        open={trainerSalaryDrawerOpen}
        trainer={trainerSalaryTrainer}
        trainerList={trainers.data ?? []}
        onClose={() => setTrainerSalaryDrawerOpen(false)}
        onSaved={() => {
          setTrainerSalaryDrawerOpen(false);
          trainerSalaries.reload();
        }}
      />
      <Drawer
        open={Boolean(assignTrainer)}
        onClose={() => {
          setAssignTrainer(null);
          setAssignMember(null);
        }}
        title={`Assign member to ${assignTrainer?.fullName ?? 'trainer'}`}
        description="Only active trainers can receive new member assignments."
        size="sm"
      >
        <div className="drawer-body">
          <MemberPicker value={assignMember ? { id: assignMember.id, fullName: assignMember.fullName, memberCode: assignMember.memberCode } : null} onChange={setAssignMember} autoFocus />
          <div className="drawer-actions drawer-actions--inline">
            <Button
              variant="secondary"
              onClick={() => {
                setAssignTrainer(null);
                setAssignMember(null);
              }}
              disabled={assignLoading}
            >
              Cancel
            </Button>
            <Button variant="primary" loading={assignLoading} disabled={!assignMember} onClick={assignMemberToTrainer}>
              Assign member
            </Button>
          </div>
        </div>
      </Drawer>
    </>
  );
}
