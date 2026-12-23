import type { GymFlowApi } from '@shared/api';

export function api(): GymFlowApi {
  if (typeof window === 'undefined' || !window.gymflow) {
    throw new Error('The GYMFlow desktop bridge is unavailable. Start the app through Electron.');
  }
  return window.gymflow;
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
