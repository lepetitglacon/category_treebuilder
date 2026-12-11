import AjaxRequest from '@typo3/core/ajax/ajax-request.js';
import { AjaxResponse } from '@typo3/core/ajax/ajax-response.js';
import type { CategoryNode, StorageFolder } from './types.js';

interface ApiPayload<T> {
  ok: boolean;
  message: string;
  data: T;
}

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly details: unknown = null) {
    super(message);
  }
}

type Query = Record<string, string | number>;

async function call<T>(route: string, method: 'GET' | 'POST', payload: Record<string, unknown> = {}): Promise<T> {
  const url = window.TYPO3.settings.ajaxUrls['ctb_' + route];
  if (!url) {
    throw new ApiError(`Unknown route ${route}`, 0);
  }
  try {
    let request = new AjaxRequest(url);
    let response: AjaxResponse;
    if (method === 'GET') {
      const query: Query = {};
      for (const [key, value] of Object.entries(payload)) {
        if (value !== null && value !== undefined) {
          query[key] = value as string | number;
        }
      }
      request = Object.keys(query).length ? request.withQueryArguments(query) : request;
      response = await request.get();
    } else {
      response = await request.post(payload, { headers: { 'Content-Type': 'application/json' } });
    }
    const result = await response.resolve<ApiPayload<T>>();
    return result.data;
  } catch (error) {
    if (error instanceof AjaxResponse || (error && typeof error === 'object' && 'response' in error)) {
      const response = (error as AjaxResponse).response;
      let body: Partial<ApiPayload<unknown>> = {};
      try {
        body = await response.json();
      } catch {
        // not JSON (fatal error page): keep the HTTP status text
      }
      throw new ApiError(body.message || response.statusText || 'Request failed', response.status, body.data ?? null);
    }
    throw error;
  }
}

/** null = all folders */
export type StorageSelection = number | null;

export const api = {
  tree: (storagePid: StorageSelection) =>
    call<{ tree: CategoryNode; storageFolders: StorageFolder[] }>('tree', 'GET', { storagePid: storagePid ?? 'all' }),
  create: (title: string, parent: number, after: number | null, storagePid: StorageSelection) =>
    call<{ uid: number }>('create', 'POST', { title, parent, after, storagePid }),
  update: (uid: number, fields: { title?: string; hidden?: boolean }) =>
    call<{ uid: number }>('update', 'POST', { uid, ...fields }),
  move: (uid: number, parent: number, after: number | null) =>
    call<{ uid: number }>('move', 'POST', { uid, parent, after }),
  delete: (uid: number) => call<{ uids: number[] }>('delete', 'POST', { uid }),
  undelete: (uids: number[]) => call<{ uids: number[] }>('undelete', 'POST', { uids }),
  deleteAll: (storagePid: StorageSelection) => call<{ uids: number[] }>('delete_all', 'POST', { storagePid }),
  import: (text: string, parent: number, after: number | null, storagePid: StorageSelection) =>
    call<{ uids: number[] }>('import', 'POST', { text, parent, after, storagePid }),
  export: (parent: number, storagePid: StorageSelection) =>
    call<{ text: string }>('export', 'GET', { parent, storagePid: storagePid ?? 'all' }),
  generate: (parent: number, count: number, storagePid: StorageSelection) =>
    call<{ uids: number[] }>('generate', 'POST', { parent, count, storagePid }),
};
