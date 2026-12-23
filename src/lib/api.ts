import type { GymFlowApi } from '@shared/api';

interface ApiResponse<T> {
  ok: boolean;
  data?: T;
  error?: { code?: string; message?: string; details?: unknown };
}

async function rpc<T>(channel: string, payload?: unknown): Promise<T> {
  const response = await fetch('/api/rpc', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify({ channel, payload })
  });
  if (!response.ok) {
    throw await errorFromResponse(response);
  }
  const body = (await response.json()) as ApiResponse<T>;
  if (!body.ok) {
    throw createError(body.error);
  }
  return body.data as T;
}

function createError(error?: { code?: string; message?: string }): Error & { code?: string } {
  const result = new Error(error?.message ?? 'Something went wrong. Please try again.') as Error & { code?: string };
  result.code = error?.code ?? 'UNKNOWN_ERROR';
  return result;
}

async function errorFromResponse(response: Response): Promise<Error & { code?: string }> {
  let error: { code?: string; message?: string } | undefined;
  try {
    const body = (await response.json()) as { error?: { code?: string; message?: string } };
    error = body.error;
  } catch {
    // Fall back to the HTTP status when the response is not JSON.
  }
  return createError(error ?? { code: `HTTP_${response.status}`, message: `The server returned ${response.status}.` });
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function pickFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.style.display = 'none';
    let settled = false;
    const finish = (file: File | null): void => {
      if (settled) return;
      settled = true;
      input.remove();
      resolve(file);
    };
    input.addEventListener('change', () => finish(input.files?.[0] ?? null));
    input.addEventListener('cancel', () => finish(null));
    document.body.appendChild(input);
    input.click();
  });
}

async function imageToAvatarDataUrl(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Choose an image file.');
  if (file.size > 15 * 1024 * 1024) throw new Error('Choose an image smaller than 15 MB.');
  const objectUrl = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error('That image could not be read. Try a JPG, PNG or WebP photo.'));
      element.src = objectUrl;
    });
    const maxSize = 512;
    const ratio = Math.min(1, maxSize / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('The image could not be processed.');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.84);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

const webApi: GymFlowApi = {
  auth: {
    setupStatus: () => rpc('auth:setup-status'),
    setup: (input) => rpc('auth:setup', input),
    login: (input) => rpc('auth:login', input),
    logout: () => rpc('auth:logout'),
    me: () => rpc('auth:me')
  },
  members: {
    list: (filters) => rpc('members:list', filters),
    get: (id) => rpc('members:get', { id }),
    create: (input) => rpc('members:create', input),
    update: (id, input) => rpc('members:update', { id, input }),
    choosePhoto: async (id) => {
      const file = await pickFile('image/jpeg,image/png,image/webp,image/bmp');
      if (!file) return null;
      const dataUrl = await imageToAvatarDataUrl(file);
      return rpc('members:set-photo', { id, dataBase64: dataUrl.slice(dataUrl.indexOf(',') + 1) });
    },
    removePhoto: (id) => rpc('members:remove-photo', { id }),
    exportCsv: async (filters) => {
      const params = new URLSearchParams();
      if (filters?.q) params.set('q', filters.q);
      if (filters?.status && filters.status !== 'all') params.set('status', filters.status);
      if (filters?.sort) params.set('sort', filters.sort);
      const response = await fetch(`/api/members/export-csv?${params.toString()}`, { credentials: 'same-origin' });
      if (!response.ok) throw await errorFromResponse(response);
      const filename =
        response.headers.get('X-Filename') ?? `GYMFlow-Members-${new Date().toISOString().slice(0, 10)}.csv`;
      downloadBlob(await response.blob(), filename);
      return { canceled: false, path: filename };
    }
  },
  plans: {
    list: () => rpc('plans:list'),
    create: (input) => rpc('plans:create', input),
    update: (id, input) => rpc('plans:update', { id, input })
  },
  subscriptions: {
    list: (filters) => rpc('subscriptions:list', filters),
    get: (id) => rpc('subscriptions:get', { id }),
    create: (input) => rpc('subscriptions:create', input),
    suspend: (input) => rpc('subscriptions:suspend', input),
    resume: (id) => rpc('subscriptions:resume', { id }),
    cancel: (input) => rpc('subscriptions:cancel', input)
  },
  payments: {
    list: (filters) => rpc('payments:list', filters),
    get: (id) => rpc('payments:get', { id }),
    create: (input) => rpc('payments:create', input)
  },
  attendance: {
    list: (filters) => rpc('attendance:list', filters),
    checkIn: (input) => rpc('attendance:check-in', input),
    checkOut: (id) => rpc('attendance:check-out', { id })
  },
  trainers: {
    list: () => rpc('trainers:list'),
    create: (input) => rpc('trainers:create', input),
    update: (id, input) => rpc('trainers:update', { id, input }),
    assign: (trainerId, memberId) => rpc('trainers:assign', { trainerId, memberId }),
    unassign: (assignmentId) => rpc('trainers:unassign', { assignmentId }),
    salaries: (trainerId) => rpc('trainers:salaries', trainerId ? { trainerId } : undefined),
    paySalary: (input) => rpc('trainers:pay-salary', input)
  },
  staff: {
    list: () => rpc('staff:list'),
    create: (input) => rpc('staff:create', input),
    update: (id, input) => rpc('staff:update', { id, input }),
    salaries: (staffId) => rpc('staff:salaries', staffId ? { staffId } : undefined),
    paySalary: (input) => rpc('staff:pay-salary', input)
  },
  expenses: {
    list: (filters) => rpc('expenses:list', filters),
    categories: () => rpc('expenses:categories'),
    createCategory: (name) => rpc('expenses:create-category', { name }),
    updateCategory: (id, input) => rpc('expenses:update-category', { id, input }),
    create: (input) => rpc('expenses:create', input),
    update: (id, input) => rpc('expenses:update', { id, input }),
    delete: (id) => rpc('expenses:delete', { id })
  },
  equipment: {
    list: () => rpc('equipment:list'),
    create: (input) => rpc('equipment:create', input),
    update: (id, input) => rpc('equipment:update', { id, input }),
    addMaintenance: (input) => rpc('equipment:add-maintenance', input)
  },
  reports: {
    dashboard: () => rpc('reports:dashboard'),
    data: (range) => rpc('reports:data', range)
  },
  settings: {
    get: () => rpc('settings:get'),
    update: (input) => rpc('settings:update', input),
    backup: async () => {
      const response = await fetch('/api/settings/backup', { credentials: 'same-origin' });
      if (!response.ok) throw await errorFromResponse(response);
      const backupPath = response.headers.get('X-Backup-Path') ?? '';
      const filename =
        response.headers.get('X-Filename') ?? backupPath.split(/[\\/]/).pop() ?? 'gymflow-backup.db';
      const blob = await response.blob();
      downloadBlob(blob, filename);
      return {
        canceled: false,
        result: {
          path: backupPath || filename,
          sizeBytes: Number(response.headers.get('X-Backup-Size') ?? blob.size)
        }
      };
    },
    restore: async () => {
      const file = await pickFile('.db,application/octet-stream');
      if (!file) return { canceled: true };
      const bytes = await file.arrayBuffer();
      const response = await fetch('/api/settings/restore', {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        credentials: 'same-origin',
        body: bytes
      });
      if (!response.ok) throw await errorFromResponse(response);
      const body = (await response.json()) as ApiResponse<{
        restoredFrom: string;
        safetyBackupPath: string;
      }>;
      if (!body.ok) throw createError(body.error);
      return { canceled: false, result: body.data };
    },
    databaseInfo: () => rpc('settings:database-info')
  },
  users: {
    list: () => rpc('users:list'),
    create: (input) => rpc('users:create', input),
    update: (id, input) => rpc('users:update', { id, input })
  },
  roles: {
    list: () => rpc('roles:list'),
    create: (input) => rpc('roles:create', input),
    update: (id, input) => rpc('roles:update', { id, input })
  },
  audit: {
    list: (filters) => rpc('audit:list', filters)
  }
};

export function api(): GymFlowApi {
  return webApi;
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === 'string' && error) return error;
  return 'Something went wrong. Please try again.';
}

export function errorCode(error: unknown): string | null {
  if (error && typeof error === 'object' && 'code' in error) {
    return typeof (error as { code?: unknown }).code === 'string' ? ((error as { code: string }).code) : null;
  }
  return null;
}
