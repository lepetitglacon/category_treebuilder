var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
import { html, LitElement, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import Modal from '@typo3/backend/modal.js';
import Notification from '@typo3/backend/notification.js';
import Severity from '@typo3/backend/severity.js';
import ImmediateAction from '@typo3/backend/action-button/immediate-action.js';
import '@typo3/backend/element/icon-element.js';
import '@typo3/backend/element/spinner-element.js';
import { api, ApiError } from './api.js';
import { t } from './lang.js';
import './category-tree.js';
import './context-menu.js';
import './text-import.js';
const DRAFT_UID = -1;
const STORAGE_KEY = 'ctb.state';
/**
 * Root component of the module: owns the state, talks to the API, renders layout + side panel.
 */
let CategoryTreeApp = class CategoryTreeApp extends LitElement {
    constructor() {
        super(...arguments);
        this.config = {
            defaultStoragePid: 0, storageFolders: [], indentSpaces: 4, canEdit: false, isAdmin: false,
            devTools: false, fakerAvailable: false, editUrl: '',
        };
        this.tree = null;
        this.storageFolders = [];
        this.storage = null;
        this.expanded = new Set([0]);
        this.selected = 0;
        this.renaming = null;
        this.draft = null;
        this.filter = '';
        this.showHidden = true;
        this.menu = null;
        this.loading = true;
        this.loadError = '';
        this.fakeCount = 10;
        this.index = new Map();
        this.onDocumentClick = (e) => {
            const button = e.target.closest('[data-ctb-action]');
            if (!button) {
                return;
            }
            e.preventDefault();
            this.onDocHeaderAction(button.dataset.ctbAction ?? '');
        };
        this.onDocumentKey = (e) => {
            const target = e.target;
            if (e.key === '/' && !target.closest('input, textarea, [contenteditable], typo3-backend-modal')) {
                e.preventDefault();
                this.querySelector('.ctb-search input')?.focus();
            }
        };
    }
    createRenderRoot() {
        return this;
    }
    connectedCallback() {
        super.connectedCallback();
        this.restoreState();
        this.storageFolders = this.config.storageFolders;
        document.addEventListener('click', this.onDocumentClick);
        document.addEventListener('keydown', this.onDocumentKey);
        void this.reload();
    }
    disconnectedCallback() {
        document.removeEventListener('click', this.onDocumentClick);
        document.removeEventListener('keydown', this.onDocumentKey);
        super.disconnectedCallback();
    }
    willUpdate(changed) {
        if (changed.has('tree')) {
            this.index.clear();
            if (this.tree) {
                this.indexNode(this.tree, null, 0);
            }
        }
    }
    /* =================================================================== render */
    render() {
        return html `
      <div class="ctb-layout">
        <section class="ctb-card ctb-main">
          ${this.renderToolbar()}
          ${this.loading && !this.tree
            ? html `<div class="ctb-loading"><typo3-backend-spinner size="medium"></typo3-backend-spinner></div>`
            : this.loadError
                ? html `<div class="callout callout-danger m-3">${this.loadError}</div>`
                : html `
                <ctb-tree class=${this.loading ? 'is-busy' : ''}
                          .root=${this.displayTree()} .expanded=${this.expanded} .selected=${this.selected}
                          .renaming=${this.renaming} .filter=${this.filter} .showHidden=${this.showHidden}
                          .canEdit=${this.config.canEdit}
                          @ctb-select=${(e) => this.select(e.detail.uid)}
                          @ctb-expanded=${(e) => this.setExpanded(e.detail.expanded)}
                          @ctb-rename=${(e) => this.rename(e.detail.uid, e.detail.title)}
                          @ctb-move=${(e) => this.move(e.detail.uid, e.detail.target, e.detail.position)}
                          @ctb-action=${(e) => this.runAction(e.detail.action, e.detail.uid, e.detail.x, e.detail.y)}>
                </ctb-tree>`}
          ${this.renderHelp()}
        </section>
        <aside class="ctb-side">
          ${this.renderDetail()}
          ${this.renderStats()}
          ${this.config.devTools ? this.renderDevTools() : nothing}
        </aside>
      </div>
      <ctb-context-menu .node=${this.menu ? this.index.get(this.menu.uid)?.node ?? null : null}
                        .x=${this.menu?.x ?? 0} .y=${this.menu?.y ?? 0}
                        .canEdit=${this.config.canEdit} .generator=${this.config.devTools && this.config.fakerAvailable}
                        @ctb-menu-select=${(e) => this.onMenuSelect(e.detail.action)}
                        @ctb-menu-close=${() => (this.menu = null)}>
      </ctb-context-menu>
    `;
    }
    renderToolbar() {
        const matches = this.filter ? this.countMatches(this.tree) : 0;
        return html `
      <div class="ctb-toolbar">
        <label class="ctb-storage">
          <span class="ctb-muted">${t('toolbar.storage')}</span>
          <select class="form-select form-select-sm" @change=${this.onStorageChange}>
            <option value="all" ?selected=${this.storage === null}>${t('toolbar.storage.all')}</option>
            ${this.storageFolders.map((folder) => html `
              <option value=${folder.pid} ?selected=${this.storage === folder.pid}>
                ${folder.pid === 0 ? t('toolbar.storage.root') : `[${folder.pid}] ${folder.title}`} (${folder.count})
              </option>`)}
          </select>
        </label>
        <div class="ctb-search">
          <typo3-backend-icon identifier="actions-search" size="small"></typo3-backend-icon>
          <input type="search" class="form-control form-control-sm" placeholder=${t('toolbar.search')}
                 .value=${this.filter} @input=${(e) => (this.filter = e.target.value.trim())}
                 @keydown=${(e) => e.key === 'Escape' && ((this.filter = ''), e.target.blur())}>
        </div>
        <div class="btn-group btn-group-sm">
          <button type="button" class="btn btn-default" @click=${this.expandAll}>${t('toolbar.expandAll')}</button>
          <button type="button" class="btn btn-default" @click=${this.collapseAll}>${t('toolbar.collapseAll')}</button>
        </div>
        <div class="form-check form-switch ctb-hidden-switch">
          <input class="form-check-input" type="checkbox" id="ctb-show-hidden" .checked=${this.showHidden}
                 @change=${(e) => { this.showHidden = e.target.checked; this.persistState(); }}>
          <label class="form-check-label" for="ctb-show-hidden">${t('toolbar.showHidden')}</label>
        </div>
        ${this.filter ? html `<span class="ctb-muted ctb-results">${t('toolbar.results', matches)}</span>` : nothing}
      </div>
    `;
    }
    renderHelp() {
        return html `
      <div class="ctb-help ctb-muted">
        <span><kbd>↑</kbd><kbd>↓</kbd> ${t('tree.help.navigate')}</span>
        <span><kbd>←</kbd><kbd>→</kbd> ${t('tree.help.toggle')}</span>
        ${this.config.canEdit ? html `
          <span><kbd>F2</kbd> ${t('tree.help.rename')}</span>
          <span><kbd>↵</kbd> ${t('tree.help.sibling')}</span>
          <span><kbd>Del</kbd> ${t('tree.help.delete')}</span>
          <span>${t('tree.help.drag')}</span>` : nothing}
      </div>
    `;
    }
    renderDetail() {
        const entry = this.index.get(this.selected);
        if (!entry || entry.node.uid <= 0) {
            return html `
        <section class="ctb-card">
          <header class="ctb-card-header">
            <typo3-backend-icon identifier="apps-pagetree-folder-root" size="small"></typo3-backend-icon>${t('detail.root')}
          </header>
          <div class="ctb-card-body">
            <p class="ctb-muted">${t('detail.rootHelp')}</p>
            ${this.config.canEdit ? html `
              <button type="button" class="btn btn-default w-100" @click=${() => this.runAction('create-child', 0)}>
                <typo3-backend-icon identifier="actions-plus" size="small"></typo3-backend-icon> ${t('detail.topLevel')}
              </button>` : nothing}
          </div>
        </section>`;
        }
        const node = entry.node;
        const descendants = this.countDescendants(node);
        const folder = this.storageFolders.find((f) => f.pid === node.pid);
        const path = this.pathOf(node).slice(1, -1);
        return html `
      <section class="ctb-card">
        <header class="ctb-card-header">
          <typo3-backend-icon identifier="mimetypes-x-sys_category" size="small"></typo3-backend-icon>${t('detail.title')}
        </header>
        <div class="ctb-card-body">
          ${path.length ? html `<nav class="ctb-crumbs">${path.map((p) => html `<button type="button" class="btn btn-link" @click=${() => this.select(p.uid)}>${p.title}</button>`)}</nav>` : nothing}
          <h2 class="ctb-detail-title">${node.title}</h2>
          <dl class="ctb-props">
            <dt>${t('detail.uid')}</dt><dd>${node.uid}</dd>
            <dt>${t('detail.folder')}</dt>
            <dd><typo3-backend-icon identifier="apps-filetree-folder-default" size="small"></typo3-backend-icon>
              ${node.pid === 0 ? t('toolbar.storage.root') : `[${node.pid}] ${folder?.title ?? ''}`}</dd>
            <dt>${t('detail.parent')}</dt>
            <dd>${entry.parent && entry.parent.uid > 0
            ? html `<button type="button" class="btn btn-link p-0" @click=${() => this.select(entry.parent.uid)}>${entry.parent.title}</button> <span class="ctb-muted">#${entry.parent.uid}</span>`
            : t('detail.parentRoot')}</dd>
            <dt>${t('detail.descendants')}</dt><dd>${descendants}</dd>
            <dt>${t('detail.status')}</dt>
            <dd>${node.hidden
            ? html `<span class="badge badge-default">${t('detail.hidden')}</span>`
            : html `<span class="badge badge-success">${t('detail.visible')}</span>`}</dd>
          </dl>
          ${this.config.canEdit ? html `
            <div class="ctb-actions">
              <button type="button" class="btn btn-default" @click=${() => this.runAction('rename', node.uid)}>
                <typo3-backend-icon identifier="actions-rename" size="small"></typo3-backend-icon> ${t('detail.rename')}</button>
              <button type="button" class="btn btn-default" @click=${() => this.runAction('edit', node.uid)}>
                <typo3-backend-icon identifier="actions-open" size="small"></typo3-backend-icon> ${t('detail.form')}</button>
              <button type="button" class="btn btn-default" @click=${() => this.runAction('create-child', node.uid)}>
                <typo3-backend-icon identifier="actions-plus" size="small"></typo3-backend-icon> ${t('detail.child')}</button>
              <button type="button" class="btn btn-default" @click=${() => this.runAction('import', node.uid)}>
                <typo3-backend-icon identifier="actions-database-import" size="small"></typo3-backend-icon> ${t('detail.import')}</button>
              <button type="button" class="btn btn-danger ctb-full" @click=${() => this.runAction('delete', node.uid)}>
                <typo3-backend-icon identifier="actions-delete" size="small"></typo3-backend-icon>
                ${descendants ? t('detail.deleteWithChildren', descendants) : t('detail.delete')}</button>
            </div>` : html `
            <button type="button" class="btn btn-default w-100" @click=${() => this.runAction('edit', node.uid)}>
              <typo3-backend-icon identifier="actions-open" size="small"></typo3-backend-icon> ${t('detail.form')}</button>`}
        </div>
      </section>`;
    }
    renderStats() {
        const nodes = this.allNodes();
        const maxDepth = nodes.reduce((max, node) => Math.max(max, this.index.get(node.uid)?.depth ?? 0), 0);
        return html `
      <section class="ctb-card ctb-stats">
        <div><strong>${nodes.length}</strong><span>${t('stats.categories')}</span></div>
        <div><strong>${maxDepth}</strong><span>${t('stats.depth')}</span></div>
        <div><strong>${nodes.filter((n) => n.hidden).length}</strong><span>${t('stats.hidden')}</span></div>
      </section>`;
    }
    renderDevTools() {
        return html `
      <details class="ctb-card ctb-dev">
        <summary class="ctb-card-header">
          <typo3-backend-icon identifier="actions-wand" size="small"></typo3-backend-icon>
          ${t('dev.title')} <span class="badge badge-warning">Development</span>
          <typo3-backend-icon class="ctb-chevron" identifier="actions-chevron-down" size="small"></typo3-backend-icon>
        </summary>
        <div class="ctb-card-body">
          ${this.config.fakerAvailable ? html `
            <p class="ctb-muted">${t('dev.generateHelp')}</p>
            <div class="input-group input-group-sm mb-3">
              <input type="number" class="form-control" min="1" max="500" .value=${String(this.fakeCount)}
                     @change=${(e) => (this.fakeCount = Math.max(1, Math.min(500, Number(e.target.value) || 10)))}>
              <button type="button" class="btn btn-default" ?disabled=${!this.config.canEdit}
                      @click=${() => this.generate(Math.max(0, this.selected), this.fakeCount)}>${t('dev.generate')}</button>
            </div>` : html `<p class="ctb-muted">${t('dev.fakerMissing')}</p>`}
          ${this.config.isAdmin ? html `
            <hr>
            <p class="ctb-muted">${t('dev.deleteAllHelp')}</p>
            <button type="button" class="btn btn-sm btn-danger" @click=${this.confirmDeleteAll}>
              <typo3-backend-icon identifier="actions-delete" size="small"></typo3-backend-icon> ${t('dev.deleteAll')}
            </button>` : nothing}
        </div>
      </details>`;
    }
    /* =================================================================== data */
    async reload() {
        this.loading = true;
        try {
            const data = await api.tree(this.storage);
            this.tree = data.tree;
            this.storageFolders = data.storageFolders;
            this.loadError = '';
            await this.updateComplete;
            if (!this.index.has(this.selected)) {
                this.selected = 0;
            }
        }
        catch (error) {
            this.loadError = this.errorMessage(error);
        }
        finally {
            this.loading = false;
        }
    }
    /** The tree with the draft row (new category being named) inserted. */
    displayTree() {
        if (!this.tree || !this.draft) {
            return this.tree;
        }
        const tree = structuredClone(this.tree);
        const parent = this.findNode(tree, this.draft.parent) ?? tree;
        const draftNode = {
            uid: DRAFT_UID, pid: parent.pid, parent: parent.uid, title: t('new.defaultTitle'),
            hidden: false, sorting: 0, orphan: false, children: [],
        };
        const afterIndex = this.draft.after === null ? -1 : parent.children.findIndex((c) => c.uid === this.draft.after);
        parent.children.splice(afterIndex < 0 ? parent.children.length : afterIndex + 1, 0, draftNode);
        return tree;
    }
    /* =================================================================== actions */
    select(uid) {
        this.selected = uid;
        this.menu = null;
    }
    setExpanded(expanded) {
        this.expanded = expanded;
        this.persistState();
    }
    expandAll() {
        this.setExpanded(new Set(this.allNodes().filter((n) => n.children.length).map((n) => n.uid).concat(0)));
    }
    collapseAll() {
        this.setExpanded(new Set([0]));
    }
    onStorageChange(e) {
        const value = e.target.value;
        this.storage = value === 'all' ? null : Number(value);
        this.persistState();
        void this.reload();
    }
    onDocHeaderAction(action) {
        const uid = Math.max(0, this.selected);
        switch (action) {
            case 'create':
                this.runAction('create-child', uid);
                break;
            case 'import':
                this.runAction('import', uid);
                break;
            case 'export':
                this.runAction('export', uid);
                break;
            case 'reload':
                void this.reload();
                break;
        }
    }
    onMenuSelect(action) {
        const uid = this.menu?.uid;
        this.menu = null;
        if (uid !== undefined) {
            this.runAction(action, uid);
        }
    }
    runAction(action, uid, x = 0, y = 0) {
        const entry = this.index.get(uid);
        if (!entry) {
            return;
        }
        switch (action) {
            case 'context-menu':
                this.menu = { uid, x, y };
                break;
            case 'rename':
                if (uid > 0)
                    this.renaming = uid;
                break;
            case 'edit':
                window.location.href = this.config.editUrl.replace('__UID__', String(uid));
                break;
            case 'toggle-hidden':
                void this.toggleHidden(entry.node);
                break;
            case 'create-child':
                this.startDraft(uid, null);
                break;
            case 'create-sibling':
                this.startDraft(entry.parent?.uid ?? 0, uid);
                break;
            case 'import':
                this.openImport(entry);
                break;
            case 'export':
                void this.openExport(entry.node);
                break;
            case 'generate':
                this.openGenerate(entry.node);
                break;
            case 'delete':
                this.confirmDelete(entry.node);
                break;
        }
    }
    startDraft(parent, after) {
        if (!this.config.canEdit) {
            return;
        }
        this.filter = '';
        this.draft = { parent, after };
        this.setExpanded(new Set(this.expanded).add(parent));
        this.selected = DRAFT_UID;
        this.renaming = DRAFT_UID;
    }
    async rename(uid, title) {
        this.renaming = null;
        if (uid === DRAFT_UID) {
            const draft = this.draft;
            this.draft = null;
            if (!draft || title === '') {
                this.selected = draft?.after ?? draft?.parent ?? 0;
                return;
            }
            try {
                const { uid: newUid } = await api.create(title, draft.parent, draft.after, this.storage);
                await this.reload();
                this.selected = newUid;
                Notification.success(t('notify.created'), title, 3);
            }
            catch (error) {
                this.notifyError(error);
                this.selected = draft.parent;
            }
            return;
        }
        const node = this.index.get(uid)?.node;
        if (!node || title === '' || title === node.title) {
            return;
        }
        const previous = node.title;
        node.title = title; // optimistic
        this.requestUpdate();
        try {
            await api.update(uid, { title });
            Notification.success(t('notify.renamed'), title, 3);
        }
        catch (error) {
            node.title = previous;
            this.requestUpdate();
            this.notifyError(error);
        }
    }
    async move(uid, targetUid, position) {
        const moved = this.index.get(uid);
        const target = this.index.get(targetUid);
        if (!moved || !target) {
            return;
        }
        let parent;
        let after;
        if (position === 'inside') {
            parent = targetUid;
            const siblings = target.node.children.filter((c) => c.uid !== uid);
            after = siblings.length ? siblings[siblings.length - 1].uid : null;
        }
        else {
            parent = target.parent?.uid ?? 0;
            if (position === 'after') {
                after = targetUid;
            }
            else {
                const siblings = (target.parent?.children ?? []).filter((c) => c.uid !== uid);
                const index = siblings.findIndex((c) => c.uid === targetUid);
                after = index > 0 ? siblings[index - 1].uid : null;
            }
        }
        try {
            await api.move(uid, parent, after);
            if (position === 'inside') {
                this.setExpanded(new Set(this.expanded).add(targetUid));
            }
            await this.reload();
            this.selected = uid;
            Notification.success(t('notify.moved'), t('notify.movedDetail', moved.node.title, t('notify.position.' + position), targetUid === 0 ? t('tree.root') : target.node.title), 3);
        }
        catch (error) {
            this.notifyError(error);
        }
    }
    async toggleHidden(node) {
        try {
            await api.update(node.uid, { hidden: !node.hidden });
            await this.reload();
            Notification.success(node.hidden ? t('notify.hiddenOff') : t('notify.hiddenOn'), node.title, 3);
        }
        catch (error) {
            this.notifyError(error);
        }
    }
    confirmDelete(node) {
        const descendants = this.countDescendants(node);
        this.ensureStylesheetInTopWindow();
        Modal.confirm(t('confirm.delete.title'), descendants ? t('confirm.delete.messageWithChildren', node.title, descendants) : t('confirm.delete.message', node.title), Severity.warning, [
            { text: t('button.cancel'), btnClass: 'btn-default', active: true, trigger: (_e, modal) => modal.hideModal() },
            {
                text: t('button.delete'), btnClass: 'btn-warning', name: 'delete',
                trigger: (_e, modal) => { modal.hideModal(); void this.delete(node, descendants); },
            },
        ]);
    }
    async delete(node, descendants) {
        try {
            const { uids } = await api.delete(node.uid);
            await this.reload();
            Notification.success(t('notify.deleted', node.title), descendants ? t('notify.deletedWithChildren', descendants) : '', 8, [{
                    label: t('notify.undo'),
                    action: new ImmediateAction(async () => {
                        try {
                            await api.undelete(uids);
                            await this.reload();
                            this.selected = node.uid;
                            Notification.info(t('notify.restored'), node.title, 3);
                        }
                        catch (error) {
                            this.notifyError(error);
                        }
                    }),
                }]);
        }
        catch (error) {
            this.notifyError(error);
        }
    }
    confirmDeleteAll() {
        const total = this.allNodes().length;
        if (total === 0) {
            return;
        }
        const content = html `
      <p>${t('confirm.deleteAll.message', total)}</p>
      <input type="number" class="form-control" id="ctb-delete-all-confirm" autocomplete="off">`;
        this.ensureStylesheetInTopWindow();
        Modal.advanced({
            title: t('confirm.deleteAll.title'),
            content,
            severity: Severity.error,
            size: 'small',
            buttons: [
                { text: t('button.cancel'), btnClass: 'btn-default', active: true, trigger: (_e, modal) => modal.hideModal() },
                {
                    text: t('button.delete'), btnClass: 'btn-danger',
                    trigger: async (_e, modal) => {
                        const input = this.queryInModal(modal, '#ctb-delete-all-confirm');
                        if (Number(input?.value) !== total) {
                            input?.classList.add('is-invalid');
                            input?.focus();
                            return;
                        }
                        modal.hideModal();
                        try {
                            const { uids } = await api.deleteAll(this.storage);
                            await this.reload();
                            Notification.success(t('notify.deletedAll', uids.length), '', 5);
                        }
                        catch (error) {
                            this.notifyError(error);
                        }
                    },
                },
            ],
        });
    }
    openImport(entry) {
        const element = document.createElement('ctb-text-import');
        element.targetTitle = entry.node.uid === 0 ? t('tree.root') : entry.node.title;
        element.allowAfter = entry.node.uid > 0;
        element.indentSpaces = this.config.indentSpaces;
        this.ensureStylesheetInTopWindow();
        const modal = Modal.advanced({
            title: t('import.title'),
            content: element,
            size: 'large',
            staticBackdrop: true,
            buttons: [
                { text: t('button.cancel'), btnClass: 'btn-default', trigger: (_e, m) => m.hideModal() },
                {
                    text: t('import.create'), btnClass: 'btn-primary', name: 'create',
                    trigger: async (_e, m) => {
                        if (!element.isValid) {
                            return;
                        }
                        const inside = element.position === 'inside' || entry.node.uid === 0;
                        const parent = inside ? entry.node.uid : entry.parent?.uid ?? 0;
                        const after = inside ? null : entry.node.uid;
                        try {
                            const { uids } = await api.import(element.text, parent, after, this.storage);
                            m.hideModal();
                            this.setExpanded(new Set(this.expanded).add(parent));
                            await this.reload();
                            if (uids.length)
                                this.selected = uids[0];
                            Notification.success(t('notify.imported', uids.length), '', 4);
                        }
                        catch (error) {
                            this.notifyError(error);
                        }
                    },
                },
            ],
        });
        const syncButton = (valid, count) => {
            const button = this.queryInModal(modal, 'button[name="create"]');
            if (button) {
                button.disabled = !valid;
                button.textContent = count ? t('import.createN', count) : t('import.create');
            }
        };
        element.addEventListener('ctb-import-change', (e) => {
            const { valid, count } = e.detail;
            syncButton(valid, count);
        });
        requestAnimationFrame(() => syncButton(false, 0));
    }
    async openExport(node) {
        try {
            const { text } = await api.export(node.uid, this.storage);
            const filename = (node.uid === 0 ? 'categories' : node.title.replace(/[^\w-]+/g, '_')) + '.txt';
            this.ensureStylesheetInTopWindow();
            Modal.advanced({
                title: t('export.title') + (node.uid > 0 ? ` — ${node.title}` : ''),
                content: html `<textarea class="form-control ctb-export-textarea" readonly rows="16" .value=${text}></textarea>`,
                size: 'medium',
                buttons: [
                    { text: t('button.close'), btnClass: 'btn-default', trigger: (_e, m) => m.hideModal() },
                    {
                        text: t('export.download'), btnClass: 'btn-default',
                        trigger: () => {
                            const link = document.createElement('a');
                            link.href = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
                            link.download = filename;
                            link.click();
                            URL.revokeObjectURL(link.href);
                        },
                    },
                    {
                        text: t('export.copy'), btnClass: 'btn-primary', active: true,
                        trigger: async () => {
                            await navigator.clipboard.writeText(text);
                            Notification.success(t('notify.copied'), '', 2);
                        },
                    },
                ],
            });
        }
        catch (error) {
            this.notifyError(error);
        }
    }
    openGenerate(node) {
        this.ensureStylesheetInTopWindow();
        Modal.advanced({
            title: t('confirm.generate.title'),
            content: html `
        <label class="form-label" for="ctb-generate-count">${t('confirm.generate.message', node.uid === 0 ? t('tree.root') : node.title)}</label>
        <input type="number" class="form-control" id="ctb-generate-count" min="1" max="500" value=${this.fakeCount}>`,
            severity: Severity.warning,
            size: 'small',
            buttons: [
                { text: t('button.cancel'), btnClass: 'btn-default', trigger: (_e, m) => m.hideModal() },
                {
                    text: t('dev.generate'), btnClass: 'btn-warning', active: true,
                    trigger: (_e, m) => {
                        const value = Number(this.queryInModal(m, '#ctb-generate-count')?.value) || this.fakeCount;
                        this.fakeCount = Math.max(1, Math.min(500, value));
                        m.hideModal();
                        void this.generate(node.uid, this.fakeCount);
                    },
                },
            ],
        });
    }
    async generate(parent, count) {
        try {
            const { uids } = await api.generate(parent, count, this.storage);
            this.setExpanded(new Set(this.expanded).add(parent));
            await this.reload();
            Notification.success(t('notify.generated', uids.length), '', 3);
        }
        catch (error) {
            this.notifyError(error);
        }
    }
    /* =================================================================== helpers */
    indexNode(node, parent, depth) {
        this.index.set(node.uid, { node, parent, depth });
        node.children.forEach((child) => this.indexNode(child, node, depth + 1));
    }
    findNode(node, uid) {
        if (node.uid === uid)
            return node;
        for (const child of node.children) {
            const found = this.findNode(child, uid);
            if (found)
                return found;
        }
        return null;
    }
    allNodes() {
        return Array.from(this.index.values()).map((e) => e.node).filter((n) => n.uid > 0);
    }
    countDescendants(node) {
        return node.children.reduce((sum, child) => sum + 1 + this.countDescendants(child), 0);
    }
    countMatches(node) {
        if (!node)
            return 0;
        const self = node.uid > 0 && node.title.toLowerCase().includes(this.filter.toLowerCase()) ? 1 : 0;
        return node.children.reduce((sum, child) => sum + this.countMatches(child), self);
    }
    pathOf(node) {
        const path = [];
        for (let entry = this.index.get(node.uid); entry; entry = entry.parent ? this.index.get(entry.parent.uid) : undefined) {
            path.unshift(entry.node);
        }
        return path;
    }
    /**
     * TYPO3 renders modals in the top backend window, outside the module iframe:
     * make the module stylesheet available there too.
     */
    ensureStylesheetInTopWindow() {
        const own = document.querySelector('link[href*="category_treebuilder"][href*="module.css"], link[href*="/Css/module.css"]');
        let topDocument;
        try {
            topDocument = (window.top ?? window).document;
        }
        catch {
            return; // cross-origin top window: nothing we can do
        }
        if (!own || topDocument === document || topDocument.getElementById('ctb-module-css')) {
            return;
        }
        const link = topDocument.createElement('link');
        link.id = 'ctb-module-css';
        link.rel = 'stylesheet';
        link.href = own.href;
        topDocument.head.append(link);
    }
    /** Modal content may live in light DOM or in the modal's shadow root depending on the core version. */
    queryInModal(modal, selector) {
        return modal.querySelector(selector) ?? modal.shadowRoot?.querySelector(selector) ?? null;
    }
    errorMessage(error) {
        if (error instanceof ApiError) {
            if (error.status === 403)
                return t('notify.forbidden');
            const details = error.details;
            const lines = (details?.errors ?? []).map((e) => (typeof e === 'string' ? e : `#${e.line}: ${e.message}`));
            return [error.message, ...lines].join('\n');
        }
        return error instanceof Error ? error.message : String(error);
    }
    notifyError(error) {
        Notification.error(t('notify.error'), this.errorMessage(error), 8);
        void this.reload();
    }
    restoreState() {
        try {
            const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
            if (saved) {
                this.storage = typeof saved.storage === 'number' ? saved.storage : null;
                this.expanded = new Set([0, ...(saved.expanded ?? [])]);
                this.showHidden = saved.showHidden ?? true;
            }
        }
        catch {
            // ignore corrupted state
        }
    }
    persistState() {
        const state = {
            storage: this.storage,
            expanded: Array.from(this.expanded).filter((uid) => uid > 0),
            showHidden: this.showHidden,
        };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    }
};
__decorate([
    property({ type: Object })
], CategoryTreeApp.prototype, "config", void 0);
__decorate([
    state()
], CategoryTreeApp.prototype, "tree", void 0);
__decorate([
    state()
], CategoryTreeApp.prototype, "storageFolders", void 0);
__decorate([
    state()
], CategoryTreeApp.prototype, "storage", void 0);
__decorate([
    state()
], CategoryTreeApp.prototype, "expanded", void 0);
__decorate([
    state()
], CategoryTreeApp.prototype, "selected", void 0);
__decorate([
    state()
], CategoryTreeApp.prototype, "renaming", void 0);
__decorate([
    state()
], CategoryTreeApp.prototype, "draft", void 0);
__decorate([
    state()
], CategoryTreeApp.prototype, "filter", void 0);
__decorate([
    state()
], CategoryTreeApp.prototype, "showHidden", void 0);
__decorate([
    state()
], CategoryTreeApp.prototype, "menu", void 0);
__decorate([
    state()
], CategoryTreeApp.prototype, "loading", void 0);
__decorate([
    state()
], CategoryTreeApp.prototype, "loadError", void 0);
__decorate([
    state()
], CategoryTreeApp.prototype, "fakeCount", void 0);
CategoryTreeApp = __decorate([
    customElement('ctb-app')
], CategoryTreeApp);
export { CategoryTreeApp };
