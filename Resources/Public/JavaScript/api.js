import AjaxRequest from '@typo3/core/ajax/ajax-request.js';
import { AjaxResponse } from '@typo3/core/ajax/ajax-response.js';
export class ApiError extends Error {
    constructor(message, status, details = null) {
        super(message);
        this.status = status;
        this.details = details;
    }
}
async function call(route, method, payload = {}) {
    const url = window.TYPO3.settings.ajaxUrls['ctb_' + route];
    if (!url) {
        throw new ApiError(`Unknown route ${route}`, 0);
    }
    try {
        let request = new AjaxRequest(url);
        let response;
        if (method === 'GET') {
            const query = {};
            for (const [key, value] of Object.entries(payload)) {
                if (value !== null && value !== undefined) {
                    query[key] = value;
                }
            }
            request = Object.keys(query).length ? request.withQueryArguments(query) : request;
            response = await request.get();
        }
        else {
            response = await request.post(payload, { headers: { 'Content-Type': 'application/json' } });
        }
        const result = await response.resolve();
        return result.data;
    }
    catch (error) {
        if (error instanceof AjaxResponse || (error && typeof error === 'object' && 'response' in error)) {
            const response = error.response;
            let body = {};
            try {
                body = await response.json();
            }
            catch {
                // not JSON (fatal error page): keep the HTTP status text
            }
            throw new ApiError(body.message || response.statusText || 'Request failed', response.status, body.data ?? null);
        }
        throw error;
    }
}
export const api = {
    tree: (storagePid) => call('tree', 'GET', { storagePid: storagePid ?? 'all' }),
    create: (title, parent, after, storagePid) => call('create', 'POST', { title, parent, after, storagePid }),
    update: (uid, fields) => call('update', 'POST', { uid, ...fields }),
    move: (uid, parent, after) => call('move', 'POST', { uid, parent, after }),
    delete: (uid) => call('delete', 'POST', { uid }),
    undelete: (uids) => call('undelete', 'POST', { uids }),
    deleteAll: (storagePid) => call('delete_all', 'POST', { storagePid }),
    import: (text, parent, after, storagePid) => call('import', 'POST', { text, parent, after, storagePid }),
    export: (parent, storagePid) => call('export', 'GET', { parent, storagePid: storagePid ?? 'all' }),
    generate: (parent, count, storagePid) => call('generate', 'POST', { parent, count, storagePid }),
};
