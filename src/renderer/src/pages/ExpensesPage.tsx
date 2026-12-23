import { useMemo, useState } from 'react';
import { Link2, Pencil, Plus, ReceiptText, Search, Settings2, Trash2 } from 'lucide-react';
import { hasPermission } from '@shared/permissions';
import { formatDate } from '@shared/dates';
import { formatMoney } from '@shared/money';
import type { ExpenseCategory, ExpenseListFilters, ExpenseView } from '@shared/types';
import { useAsync } from '../hooks/useAsync';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { api, errorMessage } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { Card, EmptyState, ErrorState, LoadingState, PageHeader, StatusBadge } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { ConfirmDialog } from '../components/ui/Overlay';
import { SearchField, SelectField, TextField } from '../components/ui/Form';
import { ExpenseFormDrawer } from '../components/expenses/ExpenseFormDrawer';
import { CategoryDrawer } from '../components/expenses/CategoryDrawer';
import { paymentMethodLabel } from '../lib/format';

export function ExpensesPage() {
  const { user } = useAuth();
  const toast = useToast();
  const canManage = hasPermission(user.permissions, 'expenses.manage');
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebouncedValue(query, 220);
  const [categoryId, setCategoryId] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [dateError, setDateError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ExpenseView | null>(null);
  const [categoriesOpen, setCategoriesOpen] = useState(false);
  const [deleting, setDeleting] = useState<ExpenseView | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  const categoriesResult = useAsync<ExpenseCategory[]>(() => api().expenses.categories(), []);
  const filters: ExpenseListFilters = useMemo(
    () => ({
      q: debouncedQuery || undefined,
      categoryId,
      from: fromDate || undefined,
      to: toDate || undefined
    }),
    [debouncedQuery, categoryId, fromDate, toDate]
  );
  const { data, loading, error, reload } = useAsync<ExpenseView[]>(() => api().expenses.list(filters), [filters]);
  const rows = data ?? [];
  const total = rows.reduce((sum, expense) => sum + expense.amountPaisa, 0);
  const hasFilters = Boolean(debouncedQuery || categoryId !== 'all' || fromDate || toDate);
  const categories = categoriesResult.data ?? [];

  function updateFrom(value: string) {
    setFromDate(value);
    setDateError(value && toDate && value > toDate ? 'The from date must be on or before the to date.' : null);
  }

  function updateTo(value: string) {
    setToDate(value);
    setDateError(fromDate && value && fromDate > value ? 'The to date must be on or after the from date.' : null);
  }

  async function confirmDelete() {
    if (!deleting) return;
    setDeleteLoading(true);
    try {
      await api().expenses.delete(deleting.id);
      toast.success('Expense was deleted.');
      setDeleting(null);
      reload();
      categoriesResult.reload();
    } catch (deleteError) {
      toast.error(errorMessage(deleteError));
    } finally {
      setDeleteLoading(false);
    }
  }

  return (
    <>
      <PageHeader
        eyebrow="Finance"
        title="Expenses"
        description="Operating costs, categorised for reporting. Salaries and equipment maintenance are added automatically."
        actions={
          canManage ? (
            <>
              <Button
                variant="secondary"
                icon={<Settings2 size={15} aria-hidden="true" />}
                onClick={() => setCategoriesOpen(true)}
              >
                Categories
              </Button>
              <Button
                variant="primary"
                icon={<Plus size={15} aria-hidden="true" />}
                onClick={() => {
                  setEditing(null);
                  setFormOpen(true);
                }}
              >
                Add expense
              </Button>
            </>
          ) : undefined
        }
      />

      <Card className="table-card">
        <div className="toolbar">
          <SearchField
            value={query}
            onChange={setQuery}
            placeholder="Search descriptions, categories or references"
            ariaLabel="Search expenses"
          />
          <SelectField aria-label="Filter by category" value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
            <option value="all">All categories</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
                {category.isActive ? '' : ' (inactive)'}
              </option>
            ))}
          </SelectField>
          <TextField aria-label="Expenses from date" type="date" value={fromDate} onChange={(event) => updateFrom(event.target.value)} />
          <TextField aria-label="Expenses to date" type="date" value={toDate} onChange={(event) => updateTo(event.target.value)} />
        </div>
        {dateError ? <div className="table-inline-error">{dateError}</div> : null}

        {loading && !data ? (
          <LoadingState label="Loading expenses…" />
        ) : error && !data ? (
          <ErrorState message={error} onRetry={reload} />
        ) : dateError ? (
          <EmptyState icon={<ReceiptText size={21} aria-hidden="true" />} title="Check the date range" description={dateError} />
        ) : rows.length === 0 ? (
          hasFilters ? (
            <EmptyState
              icon={<Search size={21} aria-hidden="true" />}
              title="No expenses match these filters"
              description="Try a different search, category or date range."
              action={
                <Button
                  variant="secondary"
                  onClick={() => {
                    setQuery('');
                    setCategoryId('all');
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
              title="No expenses recorded yet"
              description="Record rent, utilities, supplies and other operating costs. Payroll and maintenance costs will be added here automatically."
              action={
                canManage ? (
                  <Button
                    variant="primary"
                    icon={<Plus size={15} aria-hidden="true" />}
                    onClick={() => {
                      setEditing(null);
                      setFormOpen(true);
                    }}
                  >
                    Record first expense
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
                    <th>Date</th>
                    <th>Category</th>
                    <th>Description</th>
                    <th>Method</th>
                    <th>Recorded by</th>
                    <th className="num">Amount</th>
                    {canManage ? <th aria-label="Actions" /> : null}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((expense) => {
                    const linked = expense.sourceType !== 'manual';
                    return (
                      <tr key={expense.id}>
                        <td>{formatDate(expense.expenseDate)}</td>
                        <td>
                          <StatusBadge tone="neutral" dot={false}>
                            {expense.categoryName}
                          </StatusBadge>
                        </td>
                        <td>
                          <span className="cell-text">{expense.description}</span>
                          {expense.referenceNumber ? <span className="cell-sub">Ref {expense.referenceNumber}</span> : null}
                          {linked ? (
                            <span className="cell-sub cell-sub--inline">
                              <Link2 size={11} aria-hidden="true" /> Automatically added from{' '}
                              {expense.sourceType === 'salary' ? 'salary payments' : 'equipment maintenance'}
                            </span>
                          ) : null}
                        </td>
                        <td>{expense.paymentMethod ? paymentMethodLabel(expense.paymentMethod) : <span className="cell-muted">—</span>}</td>
                        <td>{expense.createdByName}</td>
                        <td className="num cell-primary">{formatMoney(expense.amountPaisa)}</td>
                        {canManage ? (
                          <td className="table-cell-action">
                            {linked ? (
                              <span className="cell-muted" title="Change this record at its source">
                                Linked
                              </span>
                            ) : (
                              <div className="row-actions">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  icon={<Pencil size={13} aria-hidden="true" />}
                                  onClick={() => {
                                    setEditing(expense);
                                    setFormOpen(true);
                                  }}
                                >
                                  Edit
                                </Button>
                                <Button
                                  variant="danger-ghost"
                                  size="sm"
                                  icon={<Trash2 size={13} aria-hidden="true" />}
                                  onClick={() => setDeleting(expense)}
                                >
                                  Delete
                                </Button>
                              </div>
                            )}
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
                {rows.length} {rows.length === 1 ? 'expense' : 'expenses'} · Total {formatMoney(total)}
              </span>
            </div>
          </>
        )}
      </Card>

      <ExpenseFormDrawer
        open={formOpen}
        expense={editing}
        categories={categories}
        onClose={() => setFormOpen(false)}
        onSaved={() => {
          setFormOpen(false);
          reload();
          categoriesResult.reload();
        }}
      />
      <CategoryDrawer
        open={categoriesOpen}
        categories={categories}
        onClose={() => setCategoriesOpen(false)}
        onChanged={() => {
          categoriesResult.reload();
          reload();
        }}
      />
      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete this expense?"
        description={
          deleting
            ? `“${deleting.description}” (${formatMoney(deleting.amountPaisa)}) will be removed permanently. This cannot be undone.`
            : ''
        }
        confirmLabel="Delete expense"
        loading={deleteLoading}
        onCancel={() => setDeleting(null)}
        onConfirm={confirmDelete}
      />
    </>
  );
}
