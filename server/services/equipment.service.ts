import { randomUUID } from 'node:crypto';
import { getDb } from '../database/connection';
import { nowIso, requireRow, writeAudit } from '../database/helpers';
import { AppError } from '../errors';
import type { EquipmentCondition } from '../../shared/constants';
import { addDaysToDate } from '../../shared/dates';
import { formatMoney } from '../../shared/money';
import type {
  EquipmentInput,
  EquipmentMaintenanceInput,
  EquipmentMaintenanceView,
  EquipmentView
} from '../../shared/types';
import { EQUIPMENT_MAINTENANCE_CATEGORY, insertSystemExpense } from './expense.service';

interface EquipmentRow {
  id: string;
  name: string;
  category: string;
  brand: string | null;
  serial_number: string | null;
  purchase_date: string | null;
  purchase_cost_paisa: number;
  condition: EquipmentCondition;
  location: string | null;
  maintenance_interval_days: number | null;
  last_maintenance_date: string | null;
  next_maintenance_date: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

interface MaintenanceRow {
  id: string;
  equipment_id: string;
  equipment_name: string;
  maintenance_date: string;
  description: string;
  cost_paisa: number;
  performed_by: string | null;
  next_due_date: string | null;
  expense_id: string | null;
  created_at: string;
  created_by_name: string | null;
}

function mapMaintenance(row: MaintenanceRow): EquipmentMaintenanceView {
  return {
    id: row.id,
    equipmentId: row.equipment_id,
    equipmentName: row.equipment_name,
    maintenanceDate: row.maintenance_date,
    description: row.description,
    costPaisa: row.cost_paisa,
    performedBy: row.performed_by,
    nextDueDate: row.next_due_date,
    expenseId: row.expense_id,
    createdAt: row.created_at,
    createdByName: row.created_by_name ?? 'System'
  };
}

function mapEquipment(row: EquipmentRow, maintenances: EquipmentMaintenanceView[]): EquipmentView {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    brand: row.brand,
    serialNumber: row.serial_number,
    purchaseDate: row.purchase_date,
    purchaseCostPaisa: row.purchase_cost_paisa,
    condition: row.condition,
    location: row.location,
    maintenanceIntervalDays: row.maintenance_interval_days,
    lastMaintenanceDate: row.last_maintenance_date,
    nextMaintenanceDate: row.next_maintenance_date,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    maintenances
  };
}

function loadMaintenanceRows(): MaintenanceRow[] {
  return getDb()
    .prepare(
      `SELECT em.id, em.equipment_id, e.name AS equipment_name, em.maintenance_date, em.description,
              em.cost_paisa, em.performed_by, em.next_due_date, em.expense_id, em.created_at,
              u.full_name AS created_by_name
       FROM equipment_maintenance em
       JOIN equipment e ON e.id = em.equipment_id
       LEFT JOIN users u ON u.id = em.created_by
       ORDER BY em.maintenance_date DESC, em.created_at DESC`
    )
    .all() as MaintenanceRow[];
}

export function listEquipment(): EquipmentView[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, name, category, brand, serial_number, purchase_date, purchase_cost_paisa, condition,
              location, maintenance_interval_days, last_maintenance_date, next_maintenance_date, notes,
              created_at, updated_at
       FROM equipment ORDER BY name COLLATE NOCASE`
    )
    .all() as EquipmentRow[];
  const byEquipment = new Map<string, EquipmentMaintenanceView[]>();
  for (const row of loadMaintenanceRows()) {
    const view = mapMaintenance(row);
    const list = byEquipment.get(view.equipmentId);
    if (list) list.push(view);
    else byEquipment.set(view.equipmentId, [view]);
  }
  return rows.map((row) => mapEquipment(row, byEquipment.get(row.id) ?? []));
}

function getEquipmentRow(equipmentId: string): EquipmentRow {
  return requireRow(
    getDb()
      .prepare(
        `SELECT id, name, category, brand, serial_number, purchase_date, purchase_cost_paisa, condition,
                location, maintenance_interval_days, last_maintenance_date, next_maintenance_date, notes,
                created_at, updated_at
         FROM equipment WHERE id = ?`
      )
      .get(equipmentId) as EquipmentRow | undefined,
    'Equipment'
  );
}

export function getEquipment(equipmentId: string): EquipmentView {
  const row = getEquipmentRow(equipmentId);
  const maintenances = loadMaintenanceRows()
    .filter((item) => item.equipment_id === equipmentId)
    .map(mapMaintenance);
  return mapEquipment(row, maintenances);
}

function suggestedNextDate(
  intervalDays: number | null,
  lastMaintenanceDate: string | null,
  purchaseDate: string | null
): string | null {
  if (!intervalDays) return null;
  if (lastMaintenanceDate) return addDaysToDate(lastMaintenanceDate, intervalDays);
  if (purchaseDate) return addDaysToDate(purchaseDate, intervalDays);
  return null;
}

export function createEquipment(input: EquipmentInput, userId: string): EquipmentView {
  const db = getDb();
  const equipmentId = randomUUID();
  const run = db.transaction(() => {
    const now = nowIso();
    const nextDate =
      input.nextMaintenanceDate ??
      suggestedNextDate(input.maintenanceIntervalDays ?? null, input.lastMaintenanceDate ?? null, input.purchaseDate ?? null);
    db.prepare(
      `INSERT INTO equipment (
        id, name, category, brand, serial_number, purchase_date, purchase_cost_paisa, condition,
        location, maintenance_interval_days, last_maintenance_date, next_maintenance_date, notes,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      equipmentId,
      input.name,
      input.category,
      input.brand ?? null,
      input.serialNumber ?? null,
      input.purchaseDate ?? null,
      input.purchaseCostPaisa,
      input.condition,
      input.location ?? null,
      input.maintenanceIntervalDays ?? null,
      input.lastMaintenanceDate ?? null,
      nextDate,
      input.notes ?? null,
      now,
      now
    );
    writeAudit(db, {
      userId,
      action: 'equipment.create',
      entityType: 'equipment',
      entityId: equipmentId,
      summary: `Added equipment ${input.name}`
    });
  });
  run();
  return getEquipment(equipmentId);
}

export function updateEquipment(equipmentId: string, input: Partial<EquipmentInput>, userId: string): EquipmentView {
  const db = getDb();
  const run = db.transaction(() => {
    const current = getEquipmentRow(equipmentId);
    const next = {
      name: input.name ?? current.name,
      category: input.category ?? current.category,
      brand: input.brand === undefined ? current.brand : input.brand,
      serialNumber: input.serialNumber === undefined ? current.serial_number : input.serialNumber,
      purchaseDate: input.purchaseDate === undefined ? current.purchase_date : input.purchaseDate,
      purchaseCostPaisa: input.purchaseCostPaisa ?? current.purchase_cost_paisa,
      condition: input.condition ?? current.condition,
      location: input.location === undefined ? current.location : input.location,
      maintenanceIntervalDays:
        input.maintenanceIntervalDays === undefined ? current.maintenance_interval_days : input.maintenanceIntervalDays,
      lastMaintenanceDate:
        input.lastMaintenanceDate === undefined ? current.last_maintenance_date : input.lastMaintenanceDate,
      nextMaintenanceDate:
        input.nextMaintenanceDate === undefined ? current.next_maintenance_date : input.nextMaintenanceDate,
      notes: input.notes === undefined ? current.notes : input.notes
    };
    db.prepare(
      `UPDATE equipment SET name = ?, category = ?, brand = ?, serial_number = ?, purchase_date = ?, purchase_cost_paisa = ?,
        condition = ?, location = ?, maintenance_interval_days = ?, last_maintenance_date = ?, next_maintenance_date = ?,
        notes = ?, updated_at = ? WHERE id = ?`
    ).run(
      next.name,
      next.category,
      next.brand,
      next.serialNumber,
      next.purchaseDate,
      next.purchaseCostPaisa,
      next.condition,
      next.location,
      next.maintenanceIntervalDays,
      next.lastMaintenanceDate,
      next.nextMaintenanceDate,
      next.notes,
      nowIso(),
      equipmentId
    );
    writeAudit(db, {
      userId,
      action: 'equipment.update',
      entityType: 'equipment',
      entityId: equipmentId,
      summary: `Updated equipment ${next.name}`
    });
  });
  run();
  return getEquipment(equipmentId);
}

export function addEquipmentMaintenance(input: EquipmentMaintenanceInput, userId: string): EquipmentView {
  const db = getDb();
  const run = db.transaction(() => {
    const equipment = getEquipmentRow(input.equipmentId);
    const maintenanceId = randomUUID();
    const now = nowIso();
    let expenseId: string | null = null;
    if (input.costPaisa > 0) {
      expenseId = insertSystemExpense(db, {
        categoryName: EQUIPMENT_MAINTENANCE_CATEGORY,
        description: `Maintenance — ${equipment.name}: ${input.description}`,
        amountPaisa: input.costPaisa,
        expenseDate: input.maintenanceDate,
        paymentMethod: null,
        notes: input.performedBy ? `Performed by ${input.performedBy}` : null,
        sourceType: 'maintenance',
        sourceId: maintenanceId,
        userId
      });
    }
    db.prepare(
      `INSERT INTO equipment_maintenance (
        id, equipment_id, maintenance_date, description, cost_paisa, performed_by, next_due_date,
        expense_id, created_by, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      maintenanceId,
      input.equipmentId,
      input.maintenanceDate,
      input.description,
      input.costPaisa,
      input.performedBy ?? null,
      input.nextDueDate ?? null,
      expenseId,
      userId,
      now
    );
    const lastMaintenanceDate =
      !equipment.last_maintenance_date || input.maintenanceDate > equipment.last_maintenance_date
        ? input.maintenanceDate
        : equipment.last_maintenance_date;
    const nextMaintenanceDate =
      input.nextDueDate ??
      (equipment.maintenance_interval_days
        ? addDaysToDate(input.maintenanceDate, equipment.maintenance_interval_days)
        : equipment.next_maintenance_date);
    db.prepare(
      'UPDATE equipment SET last_maintenance_date = ?, next_maintenance_date = ?, updated_at = ? WHERE id = ?'
    ).run(lastMaintenanceDate, nextMaintenanceDate, now, input.equipmentId);
    writeAudit(db, {
      userId,
      action: 'equipment.maintenance',
      entityType: 'equipment',
      entityId: input.equipmentId,
      summary: `Recorded maintenance for ${equipment.name}${input.costPaisa > 0 ? ` (${formatMoney(input.costPaisa)})` : ''}`
    });
  });
  run();
  return getEquipment(input.equipmentId);
}

export type { AppError };
