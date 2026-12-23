import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, CheckCircle2, Clock, LogOut, ScanLine } from 'lucide-react';
import { hasPermission } from '@shared/permissions';
import { addDaysToDate, formatDate, formatTime, todayISO } from '@shared/dates';
import type { AttendanceView, MemberListRow } from '@shared/types';
import { useAsync } from '../hooks/useAsync';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { api, errorMessage } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { Avatar, Card, CardHeader, EmptyState, ErrorState, LoadingState, PageHeader, StatusBadge } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { FormError, SearchField, TextField } from '../components/ui/Form';
import { MemberPicker, type MemberPickerSelection } from '../components/ui/MemberPicker';
import { MEMBER_STATUS_META } from '../lib/format';

function visitDuration(record: AttendanceView): string {
  if (!record.checkOutAt) return '—';
  const minutes = Math.max(0, Math.round((new Date(record.checkOutAt).getTime() - new Date(record.checkInAt).getTime()) / 60000));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}

export function AttendancePage() {
  const { user } = useAuth();
  const toast = useToast();
  const today = todayISO();
  const canManage = hasPermission(user.permissions, 'attendance.manage');
  const [selectedMember, setSelectedMember] = useState<MemberPickerSelection | null>(null);
  const [checkInNotes, setCheckInNotes] = useState('');
  const [checkingIn, setCheckingIn] = useState(false);
  const [checkInError, setCheckInError] = useState<string | null>(null);
  const [checkInResult, setCheckInResult] = useState<{ member: MemberPickerSelection; warning: string | null } | null>(null);
  const [checkOutId, setCheckOutId] = useState<string | null>(null);
  const [tab, setTab] = useState<'today' | 'history'>('today');
  const [fromDate, setFromDate] = useState(addDaysToDate(today, -6));
  const [toDate, setToDate] = useState(today);
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebouncedValue(query, 220);
  const [rangeError, setRangeError] = useState<string | null>(null);

  const todayList = useAsync<AttendanceView[]>(() => api().attendance.list({ date: today }), [today]);

  const historyFilters = useMemo(
    () => ({ from: fromDate, to: toDate, q: debouncedQuery || undefined }),
    [fromDate, toDate, debouncedQuery]
  );
  const historyList = useAsync<AttendanceView[]>(
    () => (tab === 'history' ? api().attendance.list(historyFilters) : Promise.resolve([])),
    [tab, historyFilters]
  );

  const list = tab === 'today' ? todayList : historyList;
  const rows = list.data ?? [];
  const active = rows.filter((record) => record.checkInAt.slice(0, 10) === today);

  async function handleCheckIn() {
    if (!selectedMember) return;
    setCheckInError(null);
    setCheckingIn(true);
    try {
      const result = await api().attendance.checkIn({ memberId: selectedMember.id, notes: checkInNotes || null });
      setCheckInResult({ member: selectedMember, warning: result.warning });
      setSelectedMember(null);
      setCheckInNotes('');
      todayList.reload();
      if (tab === 'history') historyList.reload();
      toast.success(`${result.record.memberName} checked in at ${formatTime(result.record.checkInAt)}.`);
    } catch (error) {
      setCheckInError(errorMessage(error));
    } finally {
      setCheckingIn(false);
    }
  }

  async function handleCheckOut(record: AttendanceView) {
    setCheckOutId(record.id);
    try {
      const updated = await api().attendance.checkOut(record.id);
      toast.success(`${updated.memberName} checked out at ${formatTime(updated.checkOutAt)}.`);
      todayList.reload();
      if (tab === 'history') historyList.reload();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setCheckOutId(null);
    }
  }

  function applyRange(nextFrom: string, nextTo: string) {
    setFromDate(nextFrom);
    setToDate(nextTo);
    if (!nextFrom || !nextTo) setRangeError('Choose both a from and to date.');
    else if (nextFrom > nextTo) setRangeError('The from date must be on or before the to date.');
    else setRangeError(null);
  }

  return (
    <>
      <PageHeader
        eyebrow="Front desk"
        title="Attendance"
        description="Fast member check-in with duplicate protection and a clear history of visits."
      />

      {canManage ? (
        <Card className="checkin-card">
          <div className="checkin-card__body">
            <div className="checkin-card__head">
              <div className="checkin-card__icon">
                <ScanLine size={19} aria-hidden="true" />
              </div>
              <div>
                <h2 className="checkin-card__title">Check in a member</h2>
                <p className="checkin-card__desc">
                  Find the member and check them in. Each member can check in once per day.
                </p>
              </div>
            </div>
            <FormError message={checkInError} />
            <div className="checkin-card__form">
              <MemberPicker
                value={selectedMember}
                onChange={(value: MemberListRow | null) =>
                  setSelectedMember(value ? { id: value.id, fullName: value.fullName, memberCode: value.memberCode } : null)
                }
                label="Member"
                autoFocus
              />
              <TextField
                label="Note (optional)"
                placeholder="Anything to remember about this visit"
                value={checkInNotes}
                maxLength={500}
                onChange={(event) => setCheckInNotes(event.target.value)}
              />
              <Button
                variant="primary"
                size="md"
                loading={checkingIn}
                disabled={!selectedMember}
                onClick={handleCheckIn}
                icon={<LogOut size={15} aria-hidden="true" style={{ transform: 'rotate(180deg)' }} />}
              >
                Check in
              </Button>
            </div>
            {checkInResult ? (
              <div className={`inline-alert${checkInResult.warning ? ' inline-alert--warning' : ''}`}>
                <CheckCircle2 size={16} aria-hidden="true" />
                <div>
                  <strong>
                    {checkInResult.member.fullName} ({checkInResult.member.memberCode}) checked in.
                  </strong>
                  <p>
                    {checkInResult.warning ??
                      'Membership is active. The visit is recorded in today’s attendance.'}
                  </p>
                </div>
              </div>
            ) : null}
          </div>
        </Card>
      ) : null}

      <div className="tabs" role="tablist" aria-label="Attendance views">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'today'}
          className={`tab${tab === 'today' ? ' tab--active' : ''}`}
          onClick={() => setTab('today')}
        >
          Today
          <span className="tab__count">{todayList.data?.length ?? 0}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'history'}
          className={`tab${tab === 'history' ? ' tab--active' : ''}`}
          onClick={() => setTab('history')}
        >
          History
        </button>
      </div>

      <Card className="table-card">
        {tab === 'history' ? (
          <div className="toolbar">
            <SearchField
              value={query}
              onChange={setQuery}
              placeholder="Search by member name, ID or phone"
              ariaLabel="Search attendance history"
            />
            <TextField
              aria-label="From date"
              type="date"
              value={fromDate}
              max={toDate || undefined}
              onChange={(event) => applyRange(event.target.value, toDate)}
            />
            <TextField
              aria-label="To date"
              type="date"
              value={toDate}
              min={fromDate || undefined}
              onChange={(event) => applyRange(fromDate, event.target.value)}
            />
            <Button
              variant="secondary"
              size="sm"
              icon={<CalendarDays size={14} aria-hidden="true" />}
              onClick={() => applyRange(addDaysToDate(today, -6), today)}
            >
              Last 7 days
            </Button>
          </div>
        ) : null}
        {tab === 'history' && rangeError ? <div className="table-inline-error">{rangeError}</div> : null}

        {list.loading && !list.data ? (
          <LoadingState label="Loading attendance…" />
        ) : list.error && !list.data ? (
          <ErrorState message={list.error} onRetry={list.reload} />
        ) : rangeError ? (
          <EmptyState
            icon={<CalendarDays size={21} aria-hidden="true" />}
            title="Choose a valid date range"
            description={rangeError}
          />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={<Clock size={21} aria-hidden="true" />}
            title={tab === 'today' ? 'No check-ins yet today' : 'No visits in this period'}
            description={
              tab === 'today'
                ? 'Check-ins recorded at reception will appear here as the day goes on.'
                : 'Try a wider date range or clear the search.'
            }
          />
        ) : (
          <>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Member</th>
                    {tab === 'history' ? <th>Date</th> : null}
                    <th>Check in</th>
                    <th>Check out</th>
                    <th>Visit</th>
                    <th>Membership</th>
                    {canManage ? <th aria-label="Actions" /> : null}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((record) => {
                    const meta = MEMBER_STATUS_META[record.memberStatus ?? 'none'];
                    const inside = !record.checkOutAt;
                    return (
                      <tr key={record.id}>
                        <td>
                          <Link to={`/members/${record.memberId}`} className="member-cell">
                            <Avatar name={record.memberName} size="sm" />
                            <span>
                              <span className="cell-primary">{record.memberName}</span>
                              <span className="cell-sub">{record.memberCode}</span>
                            </span>
                          </Link>
                        </td>
                        {tab === 'history' ? <td>{formatDate(record.date)}</td> : null}
                        <td>
                          <span className="cell-text">{formatTime(record.checkInAt)}</span>
                          {record.notes ? <span className="cell-sub">{record.notes}</span> : null}
                        </td>
                        <td>
                          {record.checkOutAt ? (
                            <span className="cell-text">{formatTime(record.checkOutAt)}</span>
                          ) : (
                            <span className="inside-pill">Inside</span>
                          )}
                        </td>
                        <td>{visitDuration(record)}</td>
                        <td>
                          <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>
                          {record.planName ? <span className="cell-sub">Ends {formatDate(record.membershipEndDate)}</span> : null}
                        </td>
                        {canManage ? (
                          <td className="table-cell-action">
                            {inside ? (
                              <Button
                                variant="secondary"
                                size="sm"
                                loading={checkOutId === record.id}
                                onClick={() => handleCheckOut(record)}
                              >
                                Check out
                              </Button>
                            ) : null}
                          </td>
                        ) : null}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="table-footer">
              <span>
                {rows.length} {rows.length === 1 ? 'visit' : 'visits'}
                {tab === 'today' ? ` · ${active.length} today` : ''}
              </span>
            </div>
          </>
        )}
      </Card>
    </>
  );
}
