import type { QuickFindBridgeApi } from '../shared/types.js';

declare global {
  interface Window {
    quickFind?: QuickFindBridgeApi;
  }
}

export {};
