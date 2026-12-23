import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { HandCoins, ReceiptText, Search } from 'lucide-react';
import { hasPermission } from '@shared/permissions';
import { formatDate, formatDateTime } from '@shared/dates';
import { formatMoney } from '@shared/money';
import { PAYMENT_METHODS, PAYMENT_METHOD_LABELS, type PaymentMethod } from '@shared/constants';
import type { AppSettings, PaymentListFilters, PaymentView } from '@shared/types';
import { useAsync } from '../hooks/useAsync';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { Avatar, Card, EmptyState, ErrorState, LoadingState, PageHeader } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { SearchField, SelectField, TextField } from '../components/ui/Form';
import { CollectPaymentDrawer } from '../components/payments/CollectPaymentDrawer';
import { ReceiptModal } from '../components/payments/ReceiptModal';
import { paymentMethodLabel } from '../lib/format';

export function PaymentsPage() {
  const { user } = useAuth();
  const canManage = hasPermission(user.permissions, 'payments.manage');
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebouncedValue(query, 220);
  const [method, setMethod] = useState<PaymentMethod | 'all'>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [dateError, setDateError] = useState<string | null>(null);
  const [collectOpen, setCollectOpen] = useState(false);
  const [receiptPayment, setReceiptPayment] = useState<PaymentView | null>(null);

  const filters: PaymentListFilters = useMemo(
    () => ({
      q: debouncedQuery || undefined,
      method,
      from: fromDate || undefined,
      to: toDate || undefined
    }),
    [debouncedQuery, method, fromDate, toDate]
  );
  const { data, loading, error, reload } = useAsync<PaymentView[]>(() => api().payments.list(filters), [filters]);
  const settingsResult = useAsync<AppSettings>(() => api().settings.get(), []);
  const rows = data ?? [];
  const total = rows.reduce((sum, payment) => sum + payment.amountPaisa, 0);
  const hasFilters = Boolean(debouncedQuery || method !== 'all' || fromDate || toDate);

  function updateFrom(value: string) {
    setFromDate(value);
    setDateError(value && toDate && value > toDate ? 'The from date must be on or before the to date.' : null);
  }

  function updateTo(value: string) {
    setToDate(value);
    setDateError(fromDate && value && fromDate > value ? 'The to date must be on or after the from date.' : null);
  }

  return (
    <>
      <PageHeader
        eyebrow="Finance"
        title="Payments"
        description="Every payment actually received, what it was applied to, and its receipt."
        actions={
          canManage ? (
            <Button variant="primary" icon={<HandCoins size={15} aria-hidden="true" />} onClick={() => setCollectOpen(true)}>
              Collect payment
            </Button>
          ) : undefined
        }
      />

      <Card className="table-card">
        <div className="toolbar">
          <SearchField
            value={query}
            onChange={setQuery}
            placeholder="Search by member, receipt or reference"
            ariaLabel="Search payments"
          />
          <SelectField
            aria-label="Filter by payment method"
            value={method}
            onChange={(event) => setMethod(event.target.value as PaymentMethod | 'all')}
          >
            <option value="all">All methods</option>
            {PAYMENT_METHODS.map((item) => (
              <option key={item} value={item}>
                {PAYMENT_METHOD_LABELS[item]}
              </option>
            ))}
          </SelectField>
          <TextField
            aria-label="Payments from date"
            type="date"
            value={fromDate}
            onChange={(event) => updateFrom(event.target.value)}
          />
          <TextField
            aria-label="Payments to date"
            type="date"
            value={toDate}
            onChange={(event) => updateTo(event.target.value)}
          />
        </div>
        {dateError ? <div className="table-inline-error">{dateError}</div> : null}

        {loading && !data ? (
          <LoadingState label="Loading payments…" />
        ) : error && !data ? (
          <ErrorState message={error} onRetry={reload} />
        ) : dateError ? (
          <EmptyState icon={<ReceiptText size={21} aria-hidden="true" />} title="Check the date range" description={dateError} />
        ) : rows.length === 0 ? (
          hasFilters ? (
            <EmptyState
              icon={<Search size={21} aria-hidden="true" />}
              title="No payments match these filters"
              description="Try a different search, method or date range."
              action={
                <Button
                  variant="secondary"
                  onClick={() => {
                    setQuery('');
                    setMethod('all');
                    setFromDate('');
                    setToDate('');
                    setDateError(null);
                  }}
                >
                  Clear filters
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={<ReceiptText size={22} aria-hidden="true" />}
              title="No payments recorded yet"
              description="Payments collected at reception, including membership sales with an initial payment, will appear here."
              action={
                canManage ? (
                  <Button variant="primary" icon={<HandCoins size={15} aria-hidden="true" />} onClick={() => setCollectOpen(true)}>
                    Collect first payment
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
                    <th>Receipt</th>
                    <th>Member</th>
                    <th>Applied to</th>
                    <th>Method</th>
                    <th>Date</th>
                    <th>Reference</th>
                    <th className="num">Amount received</th>
                    <th aria-label="Receipt" />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((payment) => {
                    const plans = Array.from(new Set(payment.allocations.map((allocation) => allocation.planName)));
                    return (
                      <tr key={payment.id}>
                        <td>
                          <span className="cell-primary cell-mono">{payment.receiptNumber}</span>
                          <span className="cell-sub">By {payment.createdByName}</span>
                        </td>
                        <td>
                          <Link to={`/members/${payment.memberId}`} className="member-cell">
                            <Avatar name={payment.memberName} size="sm" />
                            <span>
                              <span className="cell-primary">{payment.memberName}</span>
                              <span className="cell-sub">{payment.memberCode}</span>
                            </span>
                          </Link>
                        </td>
                        <td>
                          <span className="cell-text">{plans.join(', ')}</span>
                          {payment.allocations.length > 1 ? (
                            <span className="cell-sub">{payment.allocations.length} allocations</span>
                          ) : payment.allocations[0] ? (
                            <span className="cell-sub">
                              {formatDate(payment.allocations[0].periodStart, 'dd MMM')}–{formatDate(payment.allocations[0].periodEnd, 'dd MMM')}
                            </span>
                          ) : null}
                        </td>
                        <td>{paymentMethodLabel(payment.method)}</td>
                        <td>
                          <span className="cell-text">{formatDate(payment.paidAt)}</span>
                          <span className="cell-sub">{formatDateTime(payment.paidAt).split(', ')[1] ?? ''}</span>
                        </td>
                        <td>{payment.referenceNumber ?? <span className="cell-muted">—</span>}</td>
                        <td className="num cell-primary">{formatMoney(payment.amountPaisa)}</td>
                        <td className="table-cell-action">
                          <Button
                            variant="ghost"
                            size="sm"
                            icon={<ReceiptText size={14} aria-hidden="true" />}
                            onClick={() => setReceiptPayment(payment)}
                          >
                            Receipt
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="table-footer">
              <span>
                {rows.length} {rows.length === 1 ? 'payment' : 'payments'} · Total received {formatMoney(total)}
              </span>
            </div>
          </>
        )}
      </Card>

      <CollectPaymentDrawer
        open={collectOpen}
        onClose={() => setCollectOpen(false)}
        onSaved={(payment) => {
          setCollectOpen(false);
          reload();
          setReceiptPayment(payment);
        }}
      />
      <ReceiptModal
        open={Boolean(receiptPayment)}
        payment={receiptPayment}
        settings={settingsResult.data}
        onClose={() => setReceiptPayment(null)}
      />
    </>
  );
}
