var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
import { html, LitElement, nothing } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import '@typo3/backend/element/icon-element.js';
import { t } from './lang.js';
/**
 * Lightweight context menu for a category row. Emits `ctb-menu-select` {action} or `ctb-menu-close`.
 */
let ContextMenuElement = class ContextMenuElement extends LitElement {
    constructor() {
        super(...arguments);
        this.node = null;
        this.x = 0;
        this.y = 0;
        this.canEdit = false;
        this.generator = false;
        this.onDocumentPointer = (e) => {
            if (this.node && !this.contains(e.target)) {
                this.close();
            }
        };
        this.onDocumentKey = (e) => {
            if (this.node && e.key === 'Escape') {
                e.preventDefault();
                this.close();
            }
        };
    }
    createRenderRoot() {
        return this;
    }
    connectedCallback() {
        super.connectedCallback();
        document.addEventListener('pointerdown', this.onDocumentPointer, true);
        document.addEventListener('keydown', this.onDocumentKey);
        window.addEventListener('blur', this.onDocumentPointer);
    }
    disconnectedCallback() {
        document.removeEventListener('pointerdown', this.onDocumentPointer, true);
        document.removeEventListener('keydown', this.onDocumentKey);
        window.removeEventListener('blur', this.onDocumentPointer);
        super.disconnectedCallback();
    }
    updated(changed) {
        if (!this.node || !(changed.has('node') || changed.has('x') || changed.has('y'))) {
            return;
        }
        // keep the menu inside the viewport
        const menu = this.querySelector('.ctb-menu');
        if (menu) {
            const { offsetWidth: width, offsetHeight: height } = menu;
            menu.style.left = Math.max(8, Math.min(this.x, window.innerWidth - width - 8)) + 'px';
            menu.style.top = Math.max(8, Math.min(this.y, window.innerHeight - height - 8)) + 'px';
            menu.querySelector('button')?.focus();
        }
    }
    render() {
        if (!this.node) {
            return nothing;
        }
        const groups = this.canEdit
            ? [
                [
                    { action: 'rename', label: t('menu.rename'), icon: 'actions-rename', shortcut: 'F2' },
                    { action: 'edit', label: t('menu.edit'), icon: 'actions-open' },
                    { action: 'toggle-hidden', label: this.node.hidden ? t('menu.show') : t('menu.hide'), icon: this.node.hidden ? 'actions-eye' : 'actions-eye-slash' },
                ],
                [
                    { action: 'create-child', label: t('menu.newChild'), icon: 'actions-plus', shortcut: 'Ins' },
                    { action: 'create-sibling', label: t('menu.newSibling'), icon: 'actions-plus', shortcut: '↵' },
                    { action: 'import', label: t('menu.importInside'), icon: 'actions-database-import' },
                    { action: 'export', label: t('menu.exportBranch'), icon: 'actions-database-export' },
                    ...(this.generator ? [{ action: 'generate', label: t('menu.generateInside'), icon: 'actions-wand' }] : []),
                ],
                [{ action: 'delete', label: t('menu.delete'), icon: 'actions-delete', shortcut: 'Del', danger: true }],
            ]
            : [[
                    { action: 'edit', label: t('menu.edit'), icon: 'actions-open' },
                    { action: 'export', label: t('menu.exportBranch'), icon: 'actions-database-export' },
                ]];
        return html `
      <div class="ctb-menu" role="menu" @keydown=${this.onMenuKeyDown}>
        ${groups.map((items, index) => html `
          ${index > 0 ? html `<hr role="separator">` : nothing}
          ${items.map((item) => html `
            <button type="button" role="menuitem" class=${item.danger ? 'is-danger' : ''} @click=${() => this.select(item.action)}>
              <typo3-backend-icon identifier=${item.icon} size="small"></typo3-backend-icon>
              <span>${item.label}</span>
              ${item.shortcut ? html `<kbd>${item.shortcut}</kbd>` : nothing}
            </button>
          `)}
        `)}
      </div>
    `;
    }
    onMenuKeyDown(e) {
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') {
            return;
        }
        e.preventDefault();
        const buttons = Array.from(this.querySelectorAll('.ctb-menu button'));
        const index = buttons.indexOf(document.activeElement);
        const next = e.key === 'ArrowDown' ? (index + 1) % buttons.length : (index - 1 + buttons.length) % buttons.length;
        buttons[next]?.focus();
    }
    select(action) {
        this.dispatchEvent(new CustomEvent('ctb-menu-select', { detail: { action }, bubbles: true }));
    }
    close() {
        this.dispatchEvent(new CustomEvent('ctb-menu-close', { bubbles: true }));
    }
};
__decorate([
    property({ attribute: false })
], ContextMenuElement.prototype, "node", void 0);
__decorate([
    property({ type: Number })
], ContextMenuElement.prototype, "x", void 0);
__decorate([
    property({ type: Number })
], ContextMenuElement.prototype, "y", void 0);
__decorate([
    property({ type: Boolean })
], ContextMenuElement.prototype, "canEdit", void 0);
__decorate([
    property({ type: Boolean })
], ContextMenuElement.prototype, "generator", void 0);
ContextMenuElement = __decorate([
    customElement('ctb-context-menu')
], ContextMenuElement);
export { ContextMenuElement };
