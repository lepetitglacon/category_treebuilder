var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
import { html, LitElement, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import '@typo3/backend/element/icon-element.js';
import { t } from './lang.js';
/**
 * Renders the category tree. Stateless regarding data: every change is emitted as an event
 * (see TreeEventMap) and applied by <ctb-app>, which passes the new tree back.
 */
let CategoryTreeElement = class CategoryTreeElement extends LitElement {
    constructor() {
        super(...arguments);
        this.root = null;
        this.expanded = new Set([0]);
        this.selected = 0;
        this.renaming = null;
        this.filter = '';
        this.showHidden = true;
        this.canEdit = false;
        this.drop = null;
        this.dragging = null;
        this.index = new Map();
    }
    createRenderRoot() {
        return this;
    }
    /** Focus the tree container (keyboard navigation). */
    focus() {
        this.querySelector('.ctb-tree')?.focus({ preventScroll: true });
    }
    willUpdate(changed) {
        if (changed.has('root')) {
            this.index.clear();
            if (this.root) {
                this.indexNode(this.root, null, 0);
            }
        }
    }
    updated(changed) {
        if (changed.has('renaming') && this.renaming !== null) {
            const input = this.querySelector('.ctb-rename');
            input?.focus();
            input?.select();
        }
        if (changed.has('selected')) {
            this.querySelector('.ctb-row.is-selected')?.scrollIntoView({ block: 'nearest' });
        }
    }
    render() {
        if (!this.root) {
            return nothing;
        }
        const hasVisible = this.root.children.some((child) => this.isVisible(child));
        return html `
      <ul class="ctb-tree" role="tree" tabindex="0" aria-label=${t('tree.root')}
          @keydown=${this.onKeyDown}
          @dragover=${this.onDragOver} @dragleave=${this.onDragLeave} @drop=${this.onDrop}>
        ${this.renderNode(this.root, 0)}
      </ul>
      ${!hasVisible
            ? html `<p class="ctb-empty">${this.filter ? t('tree.noMatch', this.filter) : t('tree.empty')}</p>`
            : nothing}
    `;
    }
    renderNode(node, depth) {
        const children = node.children.filter((child) => this.isVisible(child));
        const open = this.isOpen(node);
        const isRoot = node.uid === 0;
        const classes = [
            'ctb-row',
            isRoot ? 'is-root' : '',
            node.uid === this.selected ? 'is-selected' : '',
            node.hidden ? 'is-hidden' : '',
            node.uid === this.dragging ? 'is-dragging' : '',
            this.drop?.uid === node.uid ? 'drop-' + this.drop.position : '',
        ].filter(Boolean).join(' ');
        return html `
      <li role="treeitem" aria-selected=${node.uid === this.selected ? 'true' : 'false'}
          aria-expanded=${children.length ? String(open) : nothing}>
        <div class=${classes} data-uid=${node.uid} style="--ctb-depth: ${depth}"
             draggable=${this.canEdit && !isRoot && this.renaming === null ? 'true' : 'false'}
             @click=${(e) => this.onRowClick(e, node)}
             @dblclick=${(e) => this.onRowDblClick(e, node)}
             @contextmenu=${(e) => this.onContextMenu(e, node)}
             @dragstart=${(e) => this.onDragStart(e, node)}
             @dragend=${this.onDragEnd}>
          <span class="ctb-guides" aria-hidden="true">${Array.from({ length: depth }, () => html `<span class="ctb-guide"></span>`)}</span>
          <button type="button" tabindex="-1" class="ctb-toggle ${children.length ? '' : 'is-empty'} ${open ? '' : 'is-closed'}"
                  aria-hidden="true" @click=${(e) => this.onToggleClick(e, node)}>
            <typo3-backend-icon identifier="actions-chevron-down" size="small"></typo3-backend-icon>
          </button>
          <typo3-backend-icon class="ctb-icon" size="small"
                              identifier=${isRoot ? 'apps-pagetree-folder-root' : 'mimetypes-x-sys_category'}
                              overlay=${node.hidden ? 'overlay-hidden' : nothing}></typo3-backend-icon>
          ${this.renaming === node.uid ? this.renderRenameInput(node) : html `<span class="ctb-title">${this.highlight(isRoot ? t('tree.root') : node.title)}</span>`}
          <span class="ctb-meta">
            ${node.orphan ? html `<span class="badge badge-warning" title=${t('tree.orphan')}>${t('tree.orphan')}</span>` : nothing}
            ${node.hidden ? html `<span>${t('tree.hidden')}</span>` : nothing}
            ${children.length && !open ? html `<span class="ctb-count">${this.countDescendants(node)}</span>` : nothing}
            ${!isRoot && node.uid > 0 ? html `<span class="ctb-uid">#${node.uid}</span>` : nothing}
            ${!isRoot && node.uid > 0
            ? html `<button type="button" tabindex="-1" class="ctb-kebab" title="…"
                        @click=${(e) => this.onKebabClick(e, node)}>
                  <typo3-backend-icon identifier="actions-menu-alternative" size="small"></typo3-backend-icon>
                </button>`
            : nothing}
          </span>
        </div>
        ${children.length && open
            ? html `<ul role="group">${repeat(children, (child) => child.uid, (child) => this.renderNode(child, depth + 1))}</ul>`
            : nothing}
      </li>
    `;
    }
    renderRenameInput(node) {
        return html `<input class="form-control form-control-sm ctb-rename" .value=${node.title} maxlength="255"
                       aria-label=${t('menu.rename')}
                       @click=${(e) => e.stopPropagation()}
                       @keydown=${(e) => this.onRenameKeyDown(e, node)}
                       @blur=${(e) => this.commitRename(node, e.target.value)}>`;
    }
    /* ---------------------------------------------------------------- helpers */
    indexNode(node, parent, depth) {
        this.index.set(node.uid, { node, parent, depth });
        node.children.forEach((child) => this.indexNode(child, node, depth + 1));
    }
    nodeMatches(node) {
        return !this.filter || node.title.toLowerCase().includes(this.filter.toLowerCase());
    }
    subtreeMatches(node) {
        return this.nodeMatches(node) || node.children.some((child) => this.subtreeMatches(child));
    }
    isVisible(node) {
        return (this.showHidden || !node.hidden) && this.subtreeMatches(node);
    }
    isOpen(node) {
        return this.expanded.has(node.uid) || (this.filter !== '' && node.children.some((child) => this.subtreeMatches(child)));
    }
    countDescendants(node) {
        return node.children.reduce((sum, child) => sum + 1 + this.countDescendants(child), 0);
    }
    highlight(title) {
        if (!this.filter) {
            return title;
        }
        const position = title.toLowerCase().indexOf(this.filter.toLowerCase());
        if (position < 0) {
            return title;
        }
        const end = position + this.filter.length;
        return html `${title.slice(0, position)}<mark>${title.slice(position, end)}</mark>${title.slice(end)}`;
    }
    /** Rows in display order, for keyboard navigation. */
    visibleRows() {
        return Array.from(this.querySelectorAll('.ctb-row')).map((row) => Number(row.dataset.uid));
    }
    isDescendantOrSelf(ancestorUid, uid) {
        for (let entry = this.index.get(uid); entry; entry = entry.parent ? this.index.get(entry.parent.uid) : undefined) {
            if (entry.node.uid === ancestorUid) {
                return true;
            }
        }
        return false;
    }
    emit(name, detail) {
        this.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true }));
    }
    action(action, uid, x, y) {
        this.emit('ctb-action', { action, uid, x, y });
    }
    /* ---------------------------------------------------------------- mouse */
    onRowClick(e, node) {
        if (e.target.closest('.ctb-rename')) {
            return;
        }
        this.emit('ctb-select', { uid: node.uid });
        this.focus();
    }
    onRowDblClick(e, node) {
        if (node.uid > 0 && this.canEdit && !e.target.closest('.ctb-toggle, .ctb-kebab, .ctb-rename')) {
            this.action('rename', node.uid);
        }
    }
    onToggleClick(e, node) {
        e.stopPropagation();
        this.toggle(node.uid);
    }
    onKebabClick(e, node) {
        e.stopPropagation();
        this.emit('ctb-select', { uid: node.uid });
        const rect = e.currentTarget.getBoundingClientRect();
        this.action('context-menu', node.uid, rect.right, rect.bottom + 4);
    }
    onContextMenu(e, node) {
        if (node.uid <= 0) {
            return;
        }
        e.preventDefault();
        this.emit('ctb-select', { uid: node.uid });
        this.action('context-menu', node.uid, e.clientX, e.clientY);
    }
    toggle(uid, open) {
        const expanded = new Set(this.expanded);
        const shouldOpen = open ?? !expanded.has(uid);
        shouldOpen ? expanded.add(uid) : expanded.delete(uid);
        this.dispatchEvent(new CustomEvent('ctb-expanded', { detail: { expanded }, bubbles: true }));
    }
    /* ---------------------------------------------------------------- rename */
    onRenameKeyDown(e, node) {
        e.stopPropagation();
        if (e.key === 'Enter') {
            e.preventDefault();
            this.commitRename(node, e.target.value);
        }
        else if (e.key === 'Escape') {
            e.preventDefault();
            this.emit('ctb-rename', { uid: node.uid, title: '' });
            this.focus();
        }
    }
    commitRename(node, value) {
        if (this.renaming !== node.uid) {
            return; // already committed (Enter, then blur)
        }
        this.emit('ctb-rename', { uid: node.uid, title: value.trim() });
        requestAnimationFrame(() => this.focus());
    }
    /* ---------------------------------------------------------------- keyboard */
    onKeyDown(e) {
        if (this.renaming !== null || e.target.closest('input')) {
            return;
        }
        const entry = this.index.get(this.selected);
        if (!entry) {
            return;
        }
        const rows = this.visibleRows();
        const position = rows.indexOf(this.selected);
        const node = entry.node;
        const hasChildren = node.children.some((child) => this.isVisible(child));
        switch (e.key) {
            case 'ArrowDown':
                if (position < rows.length - 1)
                    this.emit('ctb-select', { uid: rows[position + 1] });
                break;
            case 'ArrowUp':
                if (position > 0)
                    this.emit('ctb-select', { uid: rows[position - 1] });
                break;
            case 'ArrowRight':
                if (hasChildren && !this.isOpen(node))
                    this.toggle(node.uid, true);
                else if (hasChildren)
                    this.emit('ctb-select', { uid: rows[position + 1] });
                break;
            case 'ArrowLeft':
                if (hasChildren && this.isOpen(node) && node.uid !== 0)
                    this.toggle(node.uid, false);
                else if (entry.parent)
                    this.emit('ctb-select', { uid: entry.parent.uid });
                break;
            case 'Home':
                this.emit('ctb-select', { uid: rows[0] });
                break;
            case 'End':
                this.emit('ctb-select', { uid: rows[rows.length - 1] });
                break;
            case 'F2':
                if (node.uid > 0 && this.canEdit)
                    this.action('rename', node.uid);
                break;
            case 'Enter':
                if (this.canEdit)
                    this.action(node.uid === 0 ? 'create-child' : 'create-sibling', node.uid);
                break;
            case 'Insert':
                if (this.canEdit)
                    this.action('create-child', node.uid);
                break;
            case 'Delete':
                if (node.uid > 0 && this.canEdit)
                    this.action('delete', node.uid);
                break;
            case 'ContextMenu': {
                const row = this.querySelector('.ctb-row.is-selected')?.getBoundingClientRect();
                if (row && node.uid > 0)
                    this.action('context-menu', node.uid, row.left + 40, row.bottom);
                break;
            }
            default:
                return;
        }
        e.preventDefault();
    }
    /* ---------------------------------------------------------------- drag & drop */
    onDragStart(e, node) {
        if (!this.canEdit || node.uid <= 0) {
            e.preventDefault();
            return;
        }
        this.dragging = node.uid;
        e.dataTransfer?.setData('text/plain', String(node.uid));
        if (e.dataTransfer) {
            e.dataTransfer.effectAllowed = 'move';
        }
    }
    onDragEnd() {
        this.dragging = null;
        this.drop = null;
    }
    onDragOver(e) {
        if (this.dragging === null) {
            return;
        }
        const row = e.target.closest('.ctb-row');
        if (!row) {
            return;
        }
        const targetUid = Number(row.dataset.uid);
        if (this.isDescendantOrSelf(this.dragging, targetUid)) {
            this.drop = null;
            return; // no preventDefault: dropping is not allowed here
        }
        e.preventDefault();
        if (e.dataTransfer) {
            e.dataTransfer.dropEffect = 'move';
        }
        const rect = row.getBoundingClientRect();
        const ratio = (e.clientY - rect.top) / rect.height;
        const position = targetUid === 0 ? 'inside' : ratio < 0.3 ? 'before' : ratio > 0.7 ? 'after' : 'inside';
        if (this.drop?.uid !== targetUid || this.drop.position !== position) {
            this.drop = { uid: targetUid, position };
        }
    }
    onDragLeave(e) {
        if (!this.contains(e.relatedTarget)) {
            this.drop = null;
        }
    }
    onDrop(e) {
        e.preventDefault();
        const drop = this.drop;
        const uid = this.dragging;
        this.drop = null;
        this.dragging = null;
        if (drop && uid !== null) {
            this.emit('ctb-move', { uid, target: drop.uid, position: drop.position });
        }
    }
};
__decorate([
    property({ attribute: false })
], CategoryTreeElement.prototype, "root", void 0);
__decorate([
    property({ attribute: false })
], CategoryTreeElement.prototype, "expanded", void 0);
__decorate([
    property({ type: Number })
], CategoryTreeElement.prototype, "selected", void 0);
__decorate([
    property({ type: Number })
], CategoryTreeElement.prototype, "renaming", void 0);
__decorate([
    property()
], CategoryTreeElement.prototype, "filter", void 0);
__decorate([
    property({ type: Boolean })
], CategoryTreeElement.prototype, "showHidden", void 0);
__decorate([
    property({ type: Boolean })
], CategoryTreeElement.prototype, "canEdit", void 0);
__decorate([
    state()
], CategoryTreeElement.prototype, "drop", void 0);
__decorate([
    state()
], CategoryTreeElement.prototype, "dragging", void 0);
CategoryTreeElement = __decorate([
    customElement('ctb-tree')
], CategoryTreeElement);
export { CategoryTreeElement };
