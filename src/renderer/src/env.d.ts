/// <reference types="vite/client" />

import type { GymFlowApi } from '@shared/api';

declare global {
  interface Window {
    gymflow: GymFlowApi;
  }
}

export {};
