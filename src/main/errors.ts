import { ZodError } from 'zod';

export class AppError extends Error {
  readonly code: string;
  readonly details?: unknown;

  constructor(message: string, code = 'APP_ERROR', details?: unknown) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.details = details;
  }
}

export function notFound(entity: string): never {
  throw new AppError(`${entity} was not found. It may have been changed or removed.`, 'NOT_FOUND');
}

export function invalid(message: string, code = 'VALIDATION_ERROR'): never {
  throw new AppError(message, code);
}

export function asPublicError(error: unknown): { code: string; message: string; details?: unknown } {
  if (error instanceof AppError) {
    return { code: error.code, message: error.message, details: error.details };
  }
  if (error instanceof ZodError) {
    const issue = error.issues[0];
    const path = issue?.path?.filter((part) => part !== undefined).join('.');
    const message = issue?.message ?? 'Some of the information provided is not valid.';
    return { code: 'VALIDATION_ERROR', message: path ? `${message} (${path})` : message };
  }
  const message = error instanceof Error ? error.message : String(error);
  if (/UNIQUE constraint failed/i.test(message)) {
    return { code: 'CONFLICT', message: 'That record already exists. Check the values and try again.' };
  }
  if (/FOREIGN KEY constraint failed/i.test(message)) {
    return { code: 'IN_USE', message: 'This record is still used by other data and cannot be changed.' };
  }
  if (/CHECK constraint failed|NOT NULL constraint failed/i.test(message)) {
    return { code: 'INVALID_DATA', message: 'Some of the information provided is not valid.' };
  }
  console.error('[gymflow] unexpected error:', error);
  return { code: 'INTERNAL_ERROR', message: 'Something went wrong. Please try again.' };
}
