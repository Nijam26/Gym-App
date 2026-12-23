import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { BarChart3, CalendarRange, ChartPie, Download, FileText, TrendingUp } from 'lucide-react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import { subMonths } from 'date-fns';
import {
  addDaysToDate,
  firstDayOfMonth,
  formatDate,
  formatShortDate,
  lastDayOfMonth,
  toDateInput,
  todayISO
} from '@shared/dates';
import { formatMoney } from '@shared/money';
import { PAYMENT_METHODS, PAYMENT_METHOD_LABELS } from '@shared/constants';
import type { ReportData, ReportRange } from '@shared/types';
import { useAsync } from '../hooks/useAsync';
import { api, errorMessage } from '../lib/api';
import { useChartColors } from '../lib/chart';
import { Card, CardHeader, EmptyState, ErrorState, LoadingState, PageHeader, StatusBadge } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { TextField } from '../components/ui/Form';
import { formatCompactMoney, paymentMethodLabel } from '../lib/format';
import { SUBSCRIPTION_STATUS_META } from '../lib/format';

type ReportTab = 'overview' | 'payments' | 'expenses' | 'outstanding' | 'expiries' | 'attendance';

const TABS: Array<{ key: ReportTab; label: string }> = [
  { key: 'overview', label: 'Overview' },
  { key: 'payments', label: 'Collections' },
  { key: 'expenses', label: 'Expenses' },
  { key: 'outstanding', label: 'Outstanding dues' },
  { key: 'expiries', label: 'Upcoming expiries' },
  { key: 'attendance', label: 'Attendance' }
];

interface Preset {
  key: string;
  label: string;
  range: () => ReportRange;
}

const PRESETS: Preset[] = [
  { key: 'this-month', label: 'This month', range: () => ({ from: firstDayOfMonth(), to: lastDayOfMonth() }) },
  {
    key: 'last-month',
    label: 'Last month',
    range: () => {
      const previous = subMonths(new Date(), 1);
      return { from: toDateInput(new Date(previous.getFullYear(), previous.getMonth(), 1)), to: lastDayOfMonth(previous) };
    }
  },
  { key: 'last-30', label: 'Last 30 days', range: () => ({ from: addDaysToDate(todayISO(), -29), to: todayISO() }) },
  { key: 'this-year', label: 'This year', range: () => ({ from: `${new Date().getFullYear()}-01-01`, to: todayISO() }) }
];

function findPreset(range: ReportRange): string | null {
  const match = PRESETS.find((preset) => {
    const presetRange = preset.range();
    return presetRange.from === range.from && presetRange.to === range.to;
  });
  return match?.key ?? null;
}

export function ReportsPage() {
  const colors = useChartColors();
  const [tab, setTab] = useState<ReportTab>('overview');
  const [presetKey, setPresetKey] = useState<string | null>('this-month');
  const [range, setRange] = useState<ReportRange>({ from: firstDayOfMonth(), to: lastDayOfMonth() });
  const [rangeError, setRangeError] = useState<string | null>(null);
  const { data, loading, error, reload } = useAsync<ReportData>(
    () => (rangeError ? Promise.reject(new Error(rangeError)) : api().reports.data(range)),
    [range.from, range.to, rangeError]
  );

  const tooltipStyle = useMemo(
    () => ({
      backgroundColor: colors.tooltipBackground,
      border: `1px solid ${colors.tooltipBorder}`,
      borderRadius: 10,
      color: colors.tooltipText,
      fontSize: 12,
      padding: '8px 10px',
      boxShadow: '0 12px 28px rgba(0, 0, 0, 0.22)'
    }),
    [colors]
  );

  function applyPreset(preset: Preset) {
    setPresetKey(preset.key);
    setRangeError(null);
    setRange(preset.range());
  }

  function updateRange(next: Partial<ReportRange>) {
    const combined = { ...range, ...next };
    setRange(combined);
    setPresetKey(findPreset(combined));
    if (!combined.from || !combined.to) setRangeError('Choose both a from and to date.');
    else if (combined.from > combined.to) setRangeError('The from date must be on or before the to date.');
    else if (combined.from < '2000-01-01') setRangeError('Choose a range starting in 2000 or later.');
    else setRangeError(null);
  }

  const summary = data?.summary;
  const hasActivity = data ? data.payments.length > 0 || data.expenses.length > 0 : false;
  const methodData = data
    ? PAYMENT_METHODS.map((method) => {
        const found = data.methods.find((item) => item.method === method);
        return {
          method,
          label: PAYMENT_METHOD_LABELS[method],
          amountPaisa: found?.amountPaisa ?? 0,
          count: found?.count ?? 0
        };
      })
    : [];
  const maxMethod = Math.max(1, ...methodData.map((item) => item.amountPaisa));
  const maxCategory = Math.max(1, ...(data?.expensesByCategory.map((item) => item.amountPaisa) ?? [0]));

  return (
    <>
      <PageHeader
        eyebrow="Business"
        title="Reports"
        description="Collections, sales value, expenses, profit and loss, growth, dues and attendance for a chosen period."
      />

      <Card className="report-controls">
        <div className="report-presets" role="group" aria-label="Report period presets">
          {PRESETS.map((preset) => (
            <button
              key={preset.key}
              type="button"
              className={`preset-chip${presetKey === preset.key ? ' preset-chip--active' : ''}`}
              onClick={() => applyPreset(preset)}
            >
              {preset.label}
            </button>
          ))}
        </div>
        <div className="report-dates">
          <TextField
            label="From"
            type="date"
            value={range.from}
            onChange={(event) => updateRange({ from: event.target.value })}
          />
          <span className="report-dates__dash" aria-hidden="true">
            –
          </span>
          <TextField
            label="To"
            type="date"
            value={range.to}
            onChange={(event) => updateRange({ to: event.target.value })}
          />
        </div>
      </Card>
      {rangeError ? <div className="report-error-banner">{rangeError}</div> : null}

      {loading && !data ? (
        <Card>
          <LoadingState label="Building report…" />
        </Card>
      ) : error && !data ? (
        <Card>
          <ErrorState message={error} onRetry={reload} />
        </Card>
      ) : data && summary ? (
        <>
          <div className="report-stats">
            <div className="stat-card">
              <div className="stat-card__top">
                <span className="stat-card__label">Cash collected</span>
              </div>
              <div className="stat-card__value">{formatMoney(summary.collectedPaisa)}</div>
              <div className="stat-card__meta">
                {summary.paymentCount} {summary.paymentCount === 1 ? 'payment' : 'payments'} received
              </div>
            </div>
            <div className="stat-card">
              <div className="stat-card__top">
                <span className="stat-card__label">Membership value sold</span>
              </div>
              <div className="stat-card__value">{formatMoney(summary.billedPaisa)}</div>
              <div className="stat-card__meta">{summary.newSubscriptions} new memberships</div>
            </div>
            <div className="stat-card">
              <div className="stat-card__top">
                <span className="stat-card__label">Expenses</span>
              </div>
              <div className="stat-card__value">{formatMoney(summary.expensesPaisa)}</div>
              <div className="stat-card__meta">Salaries and maintenance included</div>
            </div>
            <div className="stat-card">
              <div className="stat-card__top">
                <span className="stat-card__label">Net cash flow</span>
              </div>
              <div className={`stat-card__value${summary.netPaisa < 0 ? ' amount-due' : ''}`}>
                {formatMoney(summary.netPaisa)}
              </div>
              <div className="stat-card__meta">Cash collected minus expenses</div>
            </div>
          </div>
          <div className="report-mini-stats">
            <span>
              <strong>{summary.newMembers}</strong> new members
            </span>
            <span>
              <strong>{summary.attendanceCount}</strong> check-ins
            </span>
            <span>
              <strong>{formatMoney(summary.outstandingPaisa)}</strong> outstanding dues across{' '}
              {summary.outstandingMembersCount} {summary.outstandingMembersCount === 1 ? 'member' : 'members'}
            </span>
          </div>

          <div className="tabs" role="tablist" aria-label="Report views">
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

          {tab === 'overview' ? (
            <>
              <div className="report-chart-grid">
                <Card className="chart-card report-chart-wide">
                  <CardHeader
                    title="Cash flow"
                    description="Cash collected versus expenses over the selected period."
                    action={
                      <span className="chart-period">
                        <CalendarRange size={14} aria-hidden="true" />
                        {formatDate(range.from, 'dd MMM')} – {formatDate(range.to, 'dd MMM yyyy')}
                      </span>
                    }
                  />
                  {hasActivity ? (
                    <>
                      <div className="chart-box">
                        <ResponsiveContainer width="100%" height={280}>
                          <ComposedChart data={data.daily} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                            <CartesianGrid stroke={colors.grid} strokeDasharray="3 3" vertical={false} />
                            <XAxis
                              dataKey="date"
                              tickLine={false}
                              axisLine={false}
                              tick={{ fill: colors.tick, fontSize: 10.5 }}
                              tickFormatter={(value: string) => formatShortDate(value, '')}
                              minTickGap={28}
                              dy={8}
                            />
                            <YAxis
                              tickLine={false}
                              axisLine={false}
                              tick={{ fill: colors.tick, fontSize: 10.5 }}
                              width={62}
                              tickFormatter={(value: number) => formatCompactMoney(value)}
                            />
                            <Tooltip
                              contentStyle={tooltipStyle}
                              labelStyle={{ color: colors.tick, marginBottom: 4 }}
                              labelFormatter={(label) => formatDate(String(label))}
                              formatter={(value, name) => [
                                formatMoney(Number(value)),
                                name === 'collectedPaisa'
                                  ? 'Cash collected'
                                  : name === 'expensesPaisa'
                                    ? 'Expenses'
                                    : 'Membership value sold'
                              ]}
                            />
                            <Area
                              type="monotone"
                              dataKey="collectedPaisa"
                              stroke={colors.accent}
                              strokeWidth={2.2}
                              fill={colors.accent}
                              fillOpacity={0.12}
                              dot={false}
                            />
                            <Line
                              type="monotone"
                              dataKey="expensesPaisa"
                              stroke={colors.danger}
                              strokeWidth={2}
                              dot={false}
                            />
                            <Line
                              type="monotone"
                              dataKey="billedPaisa"
                              stroke={colors.secondary}
                              strokeWidth={1.8}
                              strokeDasharray="5 4"
                              dot={false}
                            />
                          </ComposedChart>
                        </ResponsiveContainer>
                      </div>
                      <div className="chart-legend">
                        <span>
                          <i style={{ background: colors.accent }} /> Cash collected
                        </span>
                        <span>
                          <i style={{ background: colors.danger }} /> Expenses
                        </span>
                        <span>
                          <i style={{ background: colors.secondary }} /> Membership value sold
                        </span>
                      </div>
                    </>
                  ) : (
                    <EmptyState
                      icon={<TrendingUp size={21} aria-hidden="true" />}
                      title="No activity in this period"
                      description="Payments, membership sales and expenses recorded in this date range will appear here."
                    />
                  )}
                </Card>

                <Card className="chart-card">
                  <CardHeader title="Payment methods" description="Cash actually collected by method." />
                  {data.methods.length === 0 ? (
                    <EmptyState icon={<ChartPie size={20} aria-hidden="true" />} title="No payments in this period" />
                  ) : (
                    <ul className="breakdown-list">
                      {methodData
                        .filter((item) => item.count > 0)
                        .map((item) => (
                          <li key={item.method}>
                            <div className="breakdown-list__head">
                              <span>{item.label}</span>
                              <strong>{formatMoney(item.amountPaisa)}</strong>
                            </div>
                            <div className="breakdown-bar">
                              <span style={{ width: `${Math.max(3, (item.amountPaisa / maxMethod) * 100)}%` }} />
                            </div>
                            <span className="breakdown-list__meta">
                              {item.count} {item.count === 1 ? 'payment' : 'payments'}
                            </span>
                          </li>
                        ))}
                    </ul>
                  )}
                </Card>
              </div>

              <div className="report-chart-grid">
                <Card className="chart-card">
                  <CardHeader title="Monthly performance" description="Collected cash, value sold and expenses by month." />
                  {hasActivity ? (
                    <div className="chart-box">
                      <ResponsiveContainer width="100%" height={250}>
                        <BarChart data={data.monthly} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                          <CartesianGrid stroke={colors.grid} strokeDasharray="3 3" vertical={false} />
                          <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: colors.tick, fontSize: 10.5 }} dy={8} />
                          <YAxis
                            tickLine={false}
                            axisLine={false}
                            tick={{ fill: colors.tick, fontSize: 10.5 }}
                            width={62}
                            tickFormatter={(value: number) => formatCompactMoney(value)}
                          />
                          <Tooltip
                            cursor={{ fill: colors.grid, fillOpacity: 0.3 }}
                            contentStyle={tooltipStyle}
                            labelStyle={{ color: colors.tick, marginBottom: 4 }}
                            formatter={(value, name) => [
                              formatMoney(Number(value)),
                              name === 'collectedPaisa' ? 'Cash collected' : name === 'expensesPaisa' ? 'Expenses' : 'Value sold'
                            ]}
                          />
                          <Bar dataKey="collectedPaisa" fill={colors.accent} radius={[4, 4, 0, 0]} maxBarSize={26} />
                          <Bar dataKey="billedPaisa" fill={colors.secondary} radius={[4, 4, 0, 0]} maxBarSize={26} />
                          <Bar dataKey="expensesPaisa" fill={colors.danger} radius={[4, 4, 0, 0]} maxBarSize={26} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  ) : (
                    <EmptyState icon={<BarChart3 size={20} aria-hidden="true" />} title="No monthly data yet" />
                  )}
                </Card>

                <Card className="chart-card">
                  <CardHeader title="Expenses by category" description="Where the money went." />
                  {data.expensesByCategory.length === 0 ? (
                    <EmptyState icon={<FileText size={20} aria-hidden="true" />} title="No expenses in this period" />
                  ) : (
                    <ul className="breakdown-list">
                      {data.expensesByCategory.map((category) => (
                        <li key={category.categoryId}>
                          <div className="breakdown-list__head">
                            <span>{category.categoryName}</span>
                            <strong>{formatMoney(category.amountPaisa)}</strong>
                          </div>
                          <div className="breakdown-bar breakdown-bar--danger">
                            <span style={{ width: `${Math.max(3, (category.amountPaisa / maxCategory) * 100)}%` }} />
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>
              </div>

              <Card className="chart-card">
                <CardHeader title="Membership growth" description="New members per month in this period." />
                {data.membershipGrowth.some((point) => point.newMembers > 0) ? (
                  <div className="chart-box">
                    <ResponsiveContainer width="100%" height={220}>
                      <BarChart data={data.membershipGrowth} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                        <CartesianGrid stroke={colors.grid} strokeDasharray="3 3" vertical={false} />
                        <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: colors.tick, fontSize: 10.5 }} dy={8} />
                        <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: colors.tick, fontSize: 10.5 }} width={28} />
                        <Tooltip
                          cursor={{ fill: colors.grid, fillOpacity: 0.3 }}
                          contentStyle={tooltipStyle}
                          labelStyle={{ color: colors.tick, marginBottom: 4 }}
                          formatter={(value) => [`${Number(value)} new members`, 'Growth']}
                        />
                        <Bar dataKey="newMembers" fill={colors.accent} radius={[4, 4, 0, 0]} maxBarSize={34}>
                          {data.membershipGrowth.map((point) => (
                            <Cell key={point.month} fill={colors.accent} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <EmptyState icon={<TrendingUp size={20} aria-hidden="true" />} title="No new members in this period" />
                )}
              </Card>
            </>
          ) : null}

          {tab === 'payments' ? (
            <Card className="table-card">
              <CardHeader title="Collections" description={`Payments received between ${formatDate(range.from)} and ${formatDate(range.to)}.`} />
              {data.payments.length === 0 ? (
                <EmptyState icon={<FileText size={21} aria-hidden="true" />} title="No payments in this period" description="Try a wider date range." />
              ) : (
                <>
                  <div className="table-wrap">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Date</th>
                          <th>Receipt</th>
                          <th>Member</th>
                          <th>Method</th>
                          <th>Applied to</th>
                          <th className="num">Amount received</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.payments.map((payment) => (
                          <tr key={payment.id}>
                            <td>{formatDate(payment.paidAt)}</td>
                            <td className="cell-mono">{payment.receiptNumber}</td>
                            <td>
                              <Link to={`/members/${payment.memberId}`} className="cell-primary">
                                {payment.memberName}
                              </Link>
                              <span className="cell-sub">{payment.memberCode}</span>
                            </td>
                            <td>{paymentMethodLabel(payment.method)}</td>
                            <td>{Array.from(new Set(payment.allocations.map((allocation) => allocation.planName))).join(', ')}</td>
                            <td className="num cell-primary">{formatMoney(payment.amountPaisa)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="table-footer">
                    <span>
                      {data.payments.length} {data.payments.length === 1 ? 'payment' : 'payments'} · Total received{' '}
                      {formatMoney(summary.collectedPaisa)}
                    </span>
                  </div>
                </>
              )}
            </Card>
          ) : null}

          {tab === 'expenses' ? (
            <Card className="table-card">
              <CardHeader title="Expenses" description={`Operating costs between ${formatDate(range.from)} and ${formatDate(range.to)}.`} />
              {data.expenses.length === 0 ? (
                <EmptyState icon={<Download size={21} aria-hidden="true" />} title="No expenses in this period" description="Try a wider date range." />
              ) : (
                <>
                  <div className="table-wrap">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Date</th>
                          <th>Category</th>
                          <th>Description</th>
                          <th>Method</th>
                          <th className="num">Amount</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.expenses.map((expense) => (
                          <tr key={expense.id}>
                            <td>{formatDate(expense.expenseDate)}</td>
                            <td>
                              <StatusBadge tone="neutral" dot={false}>
                                {expense.categoryName}
                              </StatusBadge>
                            </td>
                            <td>{expense.description}</td>
                            <td>{expense.paymentMethod ? paymentMethodLabel(expense.paymentMethod) : '—'}</td>
                            <td className="num cell-primary">{formatMoney(expense.amountPaisa)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="table-footer">
                    <span>
                      {data.expenses.length} {data.expenses.length === 1 ? 'expense' : 'expenses'} · Total {formatMoney(summary.expensesPaisa)}
                    </span>
                  </div>
                </>
              )}
            </Card>
          ) : null}

          {tab === 'outstanding' ? (
            <Card className="table-card">
              <CardHeader
                title="Outstanding dues"
                description="All unpaid balances as of today, regardless of the selected report period."
              />
              {data.outstanding.length === 0 ? (
                <EmptyState icon={<BarChart3 size={21} aria-hidden="true" />} title="No outstanding dues" description="Every active membership is fully paid." />
              ) : (
                <>
                  <div className="table-wrap">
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
                        </tr>
                      </thead>
                      <tbody>
                        {data.outstanding.map((row) => {
                          const meta = SUBSCRIPTION_STATUS_META[row.status];
                          return (
                            <tr key={row.subscriptionId}>
                              <td>
                                <Link to={`/members/${row.memberId}`} className="cell-primary">
                                  {row.memberName}
                                </Link>
                                <span className="cell-sub">
                                  {row.memberCode} · {row.phone}
                                </span>
                              </td>
                              <td>{row.planName}</td>
                              <td>Ends {formatDate(row.endDate)}</td>
                              <td>
                                <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>
                              </td>
                              <td className="num">{formatMoney(row.totalPayablePaisa)}</td>
                              <td className="num">{formatMoney(row.paidPaisa)}</td>
                              <td className="num amount-due">{formatMoney(row.duePaisa)}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <div className="table-footer">
                    <span>
                      {data.outstanding.length} {data.outstanding.length === 1 ? 'balance' : 'balances'} ·{' '}
                      {formatMoney(summary.outstandingPaisa)} outstanding across {summary.outstandingMembersCount}{' '}
                      {summary.outstandingMembersCount === 1 ? 'member' : 'members'}
                    </span>
                  </div>
                </>
              )}
            </Card>
          ) : null}

          {tab === 'expiries' ? (
            <Card className="table-card">
              <CardHeader title="Upcoming expiries" description="Active memberships ending within the reminder window set in Settings." />
              {data.expiries.length === 0 ? (
                <EmptyState icon={<CalendarRange size={21} aria-hidden="true" />} title="No memberships expiring soon" description="No active membership ends within your reminder window." />
              ) : (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Member</th>
                        <th>Plan</th>
                        <th>End date</th>
                        <th>Days left</th>
                        <th className="num">Due</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.expiries.map((item) => (
                        <tr key={item.subscriptionId}>
                          <td>
                            <Link to={`/members/${item.memberId}`} className="cell-primary">
                              {item.memberName}
                            </Link>
                            <span className="cell-sub">{item.memberCode}</span>
                          </td>
                          <td>{item.planName}</td>
                          <td>{formatDate(item.endDate)}</td>
                          <td>
                            <StatusBadge tone={item.daysLeft <= 1 ? 'danger' : item.daysLeft <= 3 ? 'warning' : 'neutral'}>
                              {item.daysLeft === 0 ? 'Today' : `${item.daysLeft} days`}
                            </StatusBadge>
                          </td>
                          <td className={`num${item.duePaisa > 0 ? ' amount-due' : ''}`}>
                            {item.duePaisa > 0 ? formatMoney(item.duePaisa) : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          ) : null}

          {tab === 'attendance' ? (
            <Card className="table-card">
              <CardHeader title="Attendance" description={`Check-ins recorded between ${formatDate(range.from)} and ${formatDate(range.to)}.`} />
              {summary.attendanceCount === 0 ? (
                <EmptyState icon={<CalendarRange size={21} aria-hidden="true" />} title="No visits in this period" description="Try a wider date range." />
              ) : (
                <>
                  <div className="table-wrap">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Date</th>
                          <th className="num">Check-ins</th>
                          <th className="num">Check-outs recorded</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.attendance
                          .filter((point) => point.checkIns > 0)
                          .map((point) => (
                            <tr key={point.date}>
                              <td>{formatDate(point.date)}</td>
                              <td className="num">{point.checkIns}</td>
                              <td className="num">{point.checkOuts}</td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="table-footer">
                    <span>
                      {summary.attendanceCount} total {summary.attendanceCount === 1 ? 'visit' : 'visits'}
                    </span>
                  </div>
                </>
              )}
            </Card>
          ) : null}
        </>
      ) : null}
    </>
  );
}
