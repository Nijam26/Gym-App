import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ChevronRight, Download, Search, UserPlus, UsersRound } from 'lucide-react';
import { hasPermission } from '@shared/permissions';
import type { MemberDetail, MemberListRow } from '@shared/types';
import { useAsync } from '../hooks/useAsync';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { api, errorMessage } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { Avatar, Card, EmptyState, ErrorState, LoadingState, PageHeader, StatusBadge } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { SearchField, SelectField } from '../components/ui/Form';
import { MemberFormDrawer } from '../components/members/MemberFormDrawer';
import { formatDate } from '@shared/dates';
import { formatMoney } from '@shared/money';
import { MEMBER_STATUS_META, fileName } from '../lib/format';

const PAGE_SIZE = 10;

export function MembersPage() {
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebouncedValue(query, 220);
  const [status, setStatus] = useState<'all' | 'active' | 'expired' | 'suspended' | 'upcoming' | 'none'>('all');
  const [sort, setSort] = useState<'name' | 'joined_desc' | 'joined_asc' | 'expiry_asc' | 'dues_desc'>('joined_desc');
  const [page, setPage] = useState(1);
  const [drawerOpen, setDrawerOpen] = useState(searchParams.get('new') === '1');
  const [exporting, setExporting] = useState(false);
  const canManage = hasPermission(user.permissions, 'members.manage');

  const { data, loading, error, reload } = useAsync<MemberListRow[]>(
    () => api().members.list({ q: debouncedQuery || undefined, status, sort }),
    [debouncedQuery, status, sort]
  );

  useEffect(() => {
    setPage(1);
  }, [debouncedQuery, status, sort]);

  useEffect(() => {
    if (searchParams.get('new') === '1') setDrawerOpen(true);
  }, [searchParams]);

  const rows = data ?? [];
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const visibleRows = rows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const hasFilters = Boolean(query.trim()) || status !== 'all';

  function closeNewDrawer() {
    setDrawerOpen(false);
    if (searchParams.has('new')) {
      const next = new URLSearchParams(searchParams);
      next.delete('new');
      setSearchParams(next, { replace: true });
    }
  }

  async function handleExport() {
    setExporting(true);
    try {
      const result = await api().members.exportCsv({
        q: debouncedQuery || undefined,
        status,
        sort
      });
      if (!result.canceled && result.path) {
        toast.success(`Member list exported to ${fileName(result.path)}.`);
      }
    } catch (exportError) {
      toast.error(errorMessage(exportError));
    } finally {
      setExporting(false);
    }
  }

  function handleCreated(member: MemberDetail) {
    closeNewDrawer();
    navigate(`/members/${member.id}`);
  }

  const headerActions = (
    <>
      {rows.length > 0 ? (
        <Button
          variant="secondary"
          onClick={handleExport}
          loading={exporting}
          icon={<Download size={15} aria-hidden="true" />}
        >
          Export CSV
        </Button>
      ) : null}
      {canManage ? (
        <Button variant="primary" onClick={() => setDrawerOpen(true)} icon={<UserPlus size={15} aria-hidden="true" />}>
          Add member
        </Button>
      ) : null}
    </>
  );

  return (
    <>
      <PageHeader
        eyebrow="Members"
        title="Members"
        description="Every member, membership status and outstanding balance in one operational list."
        actions={headerActions}
      />
      <Card className="table-card">
        <div className="toolbar">
          <SearchField
            value={query}
            onChange={setQuery}
            placeholder="Search by name, member ID, phone or email"
            ariaLabel="Search members"
          />
          <SelectField
            aria-label="Filter by membership status"
            value={status}
            onChange={(event) => setStatus(event.target.value as typeof status)}
          >
            <option value="all">All statuses</option>
            <option value="active">Active</option>
            <option value="upcoming">Upcoming</option>
            <option value="expired">Expired</option>
            <option value="suspended">Suspended</option>
            <option value="none">No plan</option>
          </SelectField>
          <SelectField
            aria-label="Sort members"
            value={sort}
            onChange={(event) => setSort(event.target.value as typeof sort)}
          >
            <option value="joined_desc">Newest members</option>
            <option value="joined_asc">Oldest members</option>
            <option value="name">Name A–Z</option>
            <option value="expiry_asc">Expiring soonest</option>
            <option value="dues_desc">Highest balance</option>
          </SelectField>
        </div>

        {loading && !data ? (
          <LoadingState label="Loading members…" />
        ) : error && !data ? (
          <ErrorState message={error} onRetry={reload} />
        ) : rows.length === 0 ? (
          hasFilters ? (
            <EmptyState
              icon={<Search size={21} aria-hidden="true" />}
              title="No members match these filters"
              description="Try a different search or clear the filters to see the full member list."
              action={
                <Button
                  variant="secondary"
                  onClick={() => {
                    setQuery('');
                    setStatus('all');
                  }}
                >
                  Clear filters
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={<UsersRound size={22} aria-hidden="true" />}
              title="No members yet"
              description="Register the first member to start building your gym's membership records."
              action={
                canManage ? (
                  <Button variant="primary" onClick={() => setDrawerOpen(true)} icon={<UserPlus size={15} aria-hidden="true" />}>
                    Register first member
                  </Button>
                ) : undefined
              }
            />
          )
        ) : (
          <>
            <div className={`table-wrap${loading ? ' table-wrap--refreshing' : ''}`}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Member</th>
                    <th>Contact</th>
                    <th>Membership</th>
                    <th>Status</th>
                    <th className="num">Outstanding</th>
                    <th aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {visibleRows.map((member) => {
                    const meta = MEMBER_STATUS_META[member.status];
                    return (
                      <tr key={member.id}>
                        <td>
                          <Link to={`/members/${member.id}`} className="member-cell">
                            <Avatar name={member.fullName} size="sm" />
                            <span>
                              <span className="cell-primary">{member.fullName}</span>
                              <span className="cell-sub">{member.memberCode}</span>
                            </span>
                          </Link>
                        </td>
                        <td>
                          <span className="cell-text">{member.phone}</span>
                          {member.email ? <span className="cell-sub cell-sub--inline">{member.email}</span> : null}
                        </td>
                        <td>
                          {member.currentPlanName ? (
                            <>
                              <span className="cell-text">{member.currentPlanName}</span>
                              <span className="cell-sub">Ends {formatDate(member.currentEndDate)}</span>
                            </>
                          ) : (
                            <span className="cell-muted">No membership</span>
                          )}
                        </td>
                        <td>
                          <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>
                        </td>
                        <td className="num">
                          {member.outstandingPaisa > 0 ? (
                            <span className="amount-due">{formatMoney(member.outstandingPaisa)}</span>
                          ) : (
                            <span className="cell-muted">—</span>
                          )}
                        </td>
                        <td className="table-cell-action">
                          <Link
                            to={`/members/${member.id}`}
                            className="row-link"
                            aria-label={`Open ${member.fullName}'s profile`}
                          >
                            <ChevronRight size={17} aria-hidden="true" />
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="table-footer">
              <span>
                Showing {(safePage - 1) * PAGE_SIZE + 1}–{Math.min(safePage * PAGE_SIZE, rows.length)} of {rows.length}{' '}
                {rows.length === 1 ? 'member' : 'members'}
              </span>
              <div className="pagination">
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={safePage <= 1}
                  onClick={() => setPage((current) => Math.max(1, current - 1))}
                >
                  Previous
                </Button>
                <span className="pagination__label">
                  Page {safePage} of {pageCount}
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={safePage >= pageCount}
                  onClick={() => setPage((current) => Math.min(pageCount, current + 1))}
                >
                  Next
                </Button>
              </div>
            </div>
          </>
        )}
      </Card>

      <MemberFormDrawer
        open={drawerOpen}
        onClose={closeNewDrawer}
        onSaved={handleCreated}
      />
    </>
  );
}
