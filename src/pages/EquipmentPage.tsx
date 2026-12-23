import { useState } from 'react';
import { CalendarClock, Dumbbell, History, Pencil, Plus, Wrench } from 'lucide-react';
import { hasPermission } from '@shared/permissions';
import { EQUIPMENT_CONDITION_LABELS, type EquipmentCondition } from '@shared/constants';
import { formatDate, todayISO } from '@shared/dates';
import { formatMoney } from '@shared/money';
import type { EquipmentView } from '@shared/types';
import { useAsync } from '../hooks/useAsync';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { Card, EmptyState, ErrorState, LoadingState, PageHeader, StatusBadge } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Drawer } from '../components/ui/Overlay';
import type { Tone } from '../lib/format';
import { EquipmentFormDrawer } from '../components/equipment/EquipmentFormDrawer';
import { MaintenanceFormDrawer } from '../components/equipment/MaintenanceFormDrawer';

const CONDITION_TONES: Record<EquipmentCondition, Tone> = {
  new: 'accent',
  good: 'success',
  fair: 'info',
  needs_repair: 'warning',
  out_of_service: 'danger'
};

export function EquipmentPage() {
  const { user } = useAuth();
  const canManage = hasPermission(user.permissions, 'equipment.manage');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<EquipmentView | null>(null);
  const [maintenanceEquipment, setMaintenanceEquipment] = useState<EquipmentView | null>(null);
  const [historyEquipmentId, setHistoryEquipmentId] = useState<string | null>(null);
  const { data, loading, error, reload } = useAsync<EquipmentView[]>(() => api().equipment.list(), []);
  const equipment = data ?? [];
  const today = todayISO();
  const dueForService = equipment.filter(
    (item) => item.nextMaintenanceDate && item.nextMaintenanceDate <= today
  );
  const historyEquipment = equipment.find((item) => item.id === historyEquipmentId) ?? null;

  return (
    <>
      <PageHeader
        eyebrow="Operations"
        title="Equipment"
        description="Asset records, condition, maintenance schedules and service history for the gym floor."
        actions={
          canManage ? (
            <Button
              variant="primary"
              icon={<Plus size={15} aria-hidden="true" />}
              onClick={() => {
                setEditing(null);
                setFormOpen(true);
              }}
            >
              Add equipment
            </Button>
          ) : undefined
        }
      />

      {equipment.length > 0 ? (
        <div className="equipment-summary">
          <span>
            {equipment.length} {equipment.length === 1 ? 'asset' : 'assets'} registered
          </span>
          <span className={dueForService.length > 0 ? 'equipment-summary__due' : ''}>
            <CalendarClock size={14} aria-hidden="true" />
            {dueForService.length > 0
              ? `${dueForService.length} ${dueForService.length === 1 ? 'item is' : 'items are'} due for service`
              : 'No maintenance overdue'}
          </span>
        </div>
      ) : null}

      <Card className="table-card">
        {loading && !data ? (
          <LoadingState label="Loading equipment…" />
        ) : error && !data ? (
          <ErrorState message={error} onRetry={reload} />
        ) : equipment.length === 0 ? (
          <EmptyState
            icon={<Dumbbell size={22} aria-hidden="true" />}
            title="No equipment registered"
            description="Register treadmills, racks, machines and other assets to track condition, maintenance dates and service costs."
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
                  Register first asset
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Equipment</th>
                  <th>Category</th>
                  <th>Condition</th>
                  <th>Location</th>
                  <th>Purchase</th>
                  <th>Next maintenance</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {equipment.map((item) => {
                  const overdue = Boolean(item.nextMaintenanceDate && item.nextMaintenanceDate <= today);
                  return (
                    <tr key={item.id}>
                      <td>
                        <span className="cell-primary">{item.name}</span>
                        <span className="cell-sub">
                          {[item.brand, item.serialNumber ? `S/N ${item.serialNumber}` : null].filter(Boolean).join(' · ') || 'No serial on file'}
                        </span>
                      </td>
                      <td>{item.category}</td>
                      <td>
                        <StatusBadge tone={CONDITION_TONES[item.condition]}>{EQUIPMENT_CONDITION_LABELS[item.condition]}</StatusBadge>
                      </td>
                      <td>{item.location ?? <span className="cell-muted">—</span>}</td>
                      <td>
                        {item.purchaseDate ? (
                          <>
                            <span className="cell-text">{formatDate(item.purchaseDate)}</span>
                            <span className="cell-sub">{formatMoney(item.purchaseCostPaisa)}</span>
                          </>
                        ) : (
                          <span className="cell-muted">—</span>
                        )}
                      </td>
                      <td>
                        {item.nextMaintenanceDate ? (
                          <span className={overdue ? 'amount-due' : 'cell-text'}>
                            {formatDate(item.nextMaintenanceDate)}
                            {overdue ? ' · due' : ''}
                          </span>
                        ) : (
                          <span className="cell-muted">Not scheduled</span>
                        )}
                        {item.lastMaintenanceDate ? (
                          <span className="cell-sub">Last {formatDate(item.lastMaintenanceDate)}</span>
                        ) : null}
                      </td>
                      <td className="table-cell-action">
                        <div className="row-actions">
                          <Button
                            variant="ghost"
                            size="sm"
                            icon={<History size={14} aria-hidden="true" />}
                            onClick={() => setHistoryEquipmentId(item.id)}
                          >
                            History
                          </Button>
                          {canManage ? (
                            <>
                              <Button
                                variant="ghost"
                                size="sm"
                                icon={<Wrench size={13} aria-hidden="true" />}
                                onClick={() => setMaintenanceEquipment(item)}
                              >
                                Log service
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                icon={<Pencil size={13} aria-hidden="true" />}
                                onClick={() => {
                                  setEditing(item);
                                  setFormOpen(true);
                                }}
                              >
                                Edit
                              </Button>
                            </>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <EquipmentFormDrawer
        open={formOpen}
        equipment={editing}
        onClose={() => setFormOpen(false)}
        onSaved={() => {
          setFormOpen(false);
          reload();
        }}
      />
      <MaintenanceFormDrawer
        open={Boolean(maintenanceEquipment)}
        equipment={maintenanceEquipment}
        onClose={() => setMaintenanceEquipment(null)}
        onSaved={() => {
          setMaintenanceEquipment(null);
          reload();
        }}
      />
      <Drawer
        open={Boolean(historyEquipment)}
        onClose={() => setHistoryEquipmentId(null)}
        title={historyEquipment ? `${historyEquipment.name} — maintenance history` : 'Maintenance history'}
        description="All maintenance recorded for this asset."
        size="md"
      >
        {historyEquipment ? (
          <div className="drawer-body">
            <div className="equipment-details">
              <div>
                <span>Category</span>
                <strong>{historyEquipment.category}</strong>
              </div>
              <div>
                <span>Condition</span>
                <strong>{EQUIPMENT_CONDITION_LABELS[historyEquipment.condition]}</strong>
              </div>
              <div>
                <span>Next maintenance</span>
                <strong>{historyEquipment.nextMaintenanceDate ? formatDate(historyEquipment.nextMaintenanceDate) : 'Not scheduled'}</strong>
              </div>
              <div>
                <span>Purchase cost</span>
                <strong>{formatMoney(historyEquipment.purchaseCostPaisa)}</strong>
              </div>
            </div>
            {historyEquipment.notes ? <p className="form-note">{historyEquipment.notes}</p> : null}
            {historyEquipment.maintenances.length === 0 ? (
              <EmptyState
                icon={<Wrench size={21} aria-hidden="true" />}
                title="No maintenance recorded"
                description="Log a service visit to keep the history and costs of this asset."
              />
            ) : (
              <ul className="maintenance-list">
                {historyEquipment.maintenances.map((record) => (
                  <li key={record.id}>
                    <div className="maintenance-list__head">
                      <strong>{formatDate(record.maintenanceDate)}</strong>
                      <span className="maintenance-list__cost">{formatMoney(record.costPaisa)}</span>
                    </div>
                    <p>{record.description}</p>
                    <span className="maintenance-list__meta">
                      {record.performedBy ? `By ${record.performedBy} · ` : ''}
                      Recorded by {record.createdByName}
                      {record.nextDueDate ? ` · Next due ${formatDate(record.nextDueDate)}` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : null}
      </Drawer>
    </>
  );
}
