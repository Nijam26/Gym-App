import { contextBridge, ipcRenderer } from 'electron';
import type {
  BackupDialogResult,
  CsvExportResult,
  GymFlowApi,
  RestoreDialogResult
} from '@shared/api';

interface ApiResponse<T> {
  ok: boolean;
  data?: T;
  error?: { code: string; message: string; details?: unknown };
}

async function invoke<T>(channel: string, payload?: unknown): Promise<T> {
  const response = (await ipcRenderer.invoke(channel, payload)) as ApiResponse<T>;
  if (!response.ok) {
    const error = new Error(response.error?.message ?? 'Something went wrong.') as Error & { code?: string };
    error.code = response.error?.code ?? 'UNKNOWN_ERROR';
    throw error;
  }
  return response.data as T;
}

const api: GymFlowApi = {
  auth: {
    setupStatus: () => invoke('auth:setup-status'),
    setup: (input) => invoke('auth:setup', input),
    login: (input) => invoke('auth:login', input),
    logout: () => invoke('auth:logout'),
    me: () => invoke('auth:me')
  },
  members: {
    list: (filters) => invoke('members:list', filters),
    get: (id) => invoke('members:get', { id }),
    create: (input) => invoke('members:create', input),
    update: (id, input) => invoke('members:update', { id, input }),
    choosePhoto: (id) => invoke('members:choose-photo', { id }),
    removePhoto: (id) => invoke('members:remove-photo', { id }),
    exportCsv: (filters) => invoke<CsvExportResult>('members:export-csv', filters)
  },
  plans: {
    list: () => invoke('plans:list'),
    create: (input) => invoke('plans:create', input),
    update: (id, input) => invoke('plans:update', { id, input })
  },
  subscriptions: {
    list: (filters) => invoke('subscriptions:list', filters),
    get: (id) => invoke('subscriptions:get', { id }),
    create: (input) => invoke('subscriptions:create', input),
    suspend: (input) => invoke('subscriptions:suspend', input),
    resume: (id) => invoke('subscriptions:resume', { id }),
    cancel: (input) => invoke('subscriptions:cancel', input)
  },
  payments: {
    list: (filters) => invoke('payments:list', filters),
    get: (id) => invoke('payments:get', { id }),
    create: (input) => invoke('payments:create', input)
  },
  attendance: {
    list: (filters) => invoke('attendance:list', filters),
    checkIn: (input) => invoke('attendance:check-in', input),
    checkOut: (id) => invoke('attendance:check-out', { id })
  },
  trainers: {
    list: () => invoke('trainers:list'),
    create: (input) => invoke('trainers:create', input),
    update: (id, input) => invoke('trainers:update', { id, input }),
    assign: (trainerId, memberId) => invoke('trainers:assign', { trainerId, memberId }),
    unassign: (assignmentId) => invoke('trainers:unassign', { assignmentId })
  },
  staff: {
    list: () => invoke('staff:list'),
    create: (input) => invoke('staff:create', input),
    update: (id, input) => invoke('staff:update', { id, input }),
    salaries: (staffId) => invoke('staff:salaries', staffId ? { staffId } : undefined),
    paySalary: (input) => invoke('staff:pay-salary', input)
  },
  expenses: {
    list: (filters) => invoke('expenses:list', filters),
    categories: () => invoke('expenses:categories'),
    createCategory: (name) => invoke('expenses:create-category', { name }),
    updateCategory: (id, input) => invoke('expenses:update-category', { id, input }),
    create: (input) => invoke('expenses:create', input),
    update: (id, input) => invoke('expenses:update', { id, input }),
    delete: (id) => invoke('expenses:delete', { id })
  },
  equipment: {
    list: () => invoke('equipment:list'),
    create: (input) => invoke('equipment:create', input),
    update: (id, input) => invoke('equipment:update', { id, input }),
    addMaintenance: (input) => invoke('equipment:add-maintenance', input)
  },
  reports: {
    dashboard: () => invoke('reports:dashboard'),
    data: (range) => invoke('reports:data', range)
  },
  settings: {
    get: () => invoke('settings:get'),
    update: (input) => invoke('settings:update', input),
    backup: () => invoke<BackupDialogResult>('settings:backup'),
    restore: () => invoke<RestoreDialogResult>('settings:restore'),
    databaseInfo: () => invoke('settings:database-info')
  },
  users: {
    list: () => invoke('users:list'),
    create: (input) => invoke('users:create', input),
    update: (id, input) => invoke('users:update', { id, input })
  },
  roles: {
    list: () => invoke('roles:list'),
    create: (input) => invoke('roles:create', input),
    update: (id, input) => invoke('roles:update', { id, input })
  },
  audit: {
    list: (filters) => invoke('audit:list', filters)
  }
};

contextBridge.exposeInMainWorld('gymflow', api);
