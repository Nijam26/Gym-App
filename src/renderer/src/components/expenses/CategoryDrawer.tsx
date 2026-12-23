import { useState, type FormEvent } from 'react';
import { Check, Pencil, Plus, X } from 'lucide-react';
import type { ExpenseCategory } from '@shared/types';
import { api, errorMessage } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import { Button, IconButton } from '../ui/Button';
import { Drawer } from '../ui/Overlay';
import { FormError, TextField } from '../ui/Form';

export function CategoryDrawer({
  open,
  categories,
  onClose,
  onChanged
}: {
  open: boolean;
  categories: ExpenseCategory[];
  onClose: () => void;
  onChanged: () => void;
}) {
  const toast = useToast();
  const [newName, setNewName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function addCategory(event: FormEvent) {
    event.preventDefault();
    setError(null);
    const name = newName.trim();
    if (!name) {
      setError('Enter a category name.');
      return;
    }
    setBusy(true);
    try {
      await api().expenses.createCategory(name);
      toast.success(`Category “${name}” was added.`);
      setNewName('');
      onChanged();
    } catch (addError) {
      setError(errorMessage(addError));
    } finally {
      setBusy(false);
    }
  }

  async function saveRename(category: ExpenseCategory) {
    const name = editingName.trim();
    if (!name) return;
    setBusy(true);
    try {
      await api().expenses.updateCategory(category.id, { name });
      toast.success(`Category renamed to “${name}”.`);
      setEditingId(null);
      onChanged();
    } catch (renameError) {
      toast.error(errorMessage(renameError));
    } finally {
      setBusy(false);
    }
  }

  async function toggleActive(category: ExpenseCategory) {
    setBusy(true);
    try {
      await api().expenses.updateCategory(category.id, { isActive: !category.isActive });
      toast.success(`${category.name} is now ${category.isActive ? 'inactive' : 'active'}.`);
      onChanged();
    } catch (toggleError) {
      toast.error(errorMessage(toggleError));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Expense categories"
      description="Group expenses for clearer reporting. Inactive categories stay on old expenses but cannot be selected for new ones."
      size="sm"
    >
      <div className="drawer-body">
        <form className="category-add" onSubmit={addCategory}>
          <TextField
            label="New category"
            placeholder="e.g. Insurance"
            value={newName}
            maxLength={80}
            onChange={(event) => setNewName(event.target.value)}
          />
          <Button type="submit" variant="primary" loading={busy} icon={<Plus size={15} aria-hidden="true" />}>
            Add
          </Button>
        </form>
        <FormError message={error} />
        <ul className="category-list">
          {categories.map((category) => (
            <li key={category.id} className={category.isActive ? '' : 'category-list__item--inactive'}>
              {editingId === category.id ? (
                <>
                  <input
                    className="input"
                    value={editingName}
                    onChange={(event) => setEditingName(event.target.value)}
                    aria-label={`Rename ${category.name}`}
                    autoFocus
                  />
                  <IconButton label="Save new name" onClick={() => saveRename(category)} disabled={busy}>
                    <Check size={15} aria-hidden="true" />
                  </IconButton>
                  <IconButton label="Cancel rename" onClick={() => setEditingId(null)} disabled={busy}>
                    <X size={15} aria-hidden="true" />
                  </IconButton>
                </>
              ) : (
                <>
                  <span className="category-list__name">
                    {category.name}
                    <span>
                      {category.expenseCount ?? 0} {category.expenseCount === 1 ? 'expense' : 'expenses'}
                      {category.isActive ? '' : ' · inactive'}
                    </span>
                  </span>
                  <IconButton
                    label={`Rename ${category.name}`}
                    onClick={() => {
                      setEditingId(category.id);
                      setEditingName(category.name);
                    }}
                    disabled={busy}
                  >
                    <Pencil size={14} aria-hidden="true" />
                  </IconButton>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => toggleActive(category)}
                    disabled={busy}
                  >
                    {category.isActive ? 'Deactivate' : 'Activate'}
                  </Button>
                </>
              )}
            </li>
          ))}
        </ul>
      </div>
    </Drawer>
  );
}
