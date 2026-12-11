import { html, LitElement, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import '@typo3/backend/element/icon-element.js';
import type { CategoryNode, NodeAction } from './types.js';
import { t } from './lang.js';

interface MenuItem {
  action: NodeAction;
  label: string;
  icon: string;
  shortcut?: string;
  danger?: boolean;
}

/**
 * Lightweight context menu for a category row. Emits `ctb-menu-select` {action} or `ctb-menu-close`.
 */
@customElement('ctb-context-menu')
export class ContextMenuElement extends LitElement {
  @property({ attribute: false }) node: CategoryNode | null = null;
  @property({ type: Number }) x = 0;
  @property({ type: Number }) y = 0;
  @property({ type: Boolean }) canEdit = false;
  @property({ type: Boolean }) generator = false;

  private readonly onDocumentPointer = (e: Event): void => {
    if (this.node && !this.contains(e.target as Node)) {
      this.close();
    }
  };

  private readonly onDocumentKey = (e: KeyboardEvent): void => {
    if (this.node && e.key === 'Escape') {
      e.preventDefault();
      this.close();
    }
  };

  protected override createRenderRoot(): HTMLElement {
    return this;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    document.addEventListener('pointerdown', this.onDocumentPointer, true);
    document.addEventListener('keydown', this.onDocumentKey);
    window.addEventListener('blur', this.onDocumentPointer);
  }

  override disconnectedCallback(): void {
    document.removeEventListener('pointerdown', this.onDocumentPointer, true);
    document.removeEventListener('keydown', this.onDocumentKey);
    window.removeEventListener('blur', this.onDocumentPointer);
    super.disconnectedCallback();
  }

  protected override updated(changed: PropertyValues<this>): void {
    if (!this.node || !(changed.has('node') || changed.has('x') || changed.has('y'))) {
      return;
    }
    // keep the menu inside the viewport
    const menu = this.querySelector<HTMLElement>('.ctb-menu');
    if (menu) {
      const { offsetWidth: width, offsetHeight: height } = menu;
      menu.style.left = Math.max(8, Math.min(this.x, window.innerWidth - width - 8)) + 'px';
      menu.style.top = Math.max(8, Math.min(this.y, window.innerHeight - height - 8)) + 'px';
      menu.querySelector<HTMLElement>('button')?.focus();
    }
  }

  protected override render(): TemplateResult | typeof nothing {
    if (!this.node) {
      return nothing;
    }
    const groups: MenuItem[][] = this.canEdit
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
            ...(this.generator ? [{ action: 'generate', label: t('menu.generateInside'), icon: 'actions-wand' } as MenuItem] : []),
          ],
          [{ action: 'delete', label: t('menu.delete'), icon: 'actions-delete', shortcut: 'Del', danger: true }],
        ]
      : [[
          { action: 'edit', label: t('menu.edit'), icon: 'actions-open' },
          { action: 'export', label: t('menu.exportBranch'), icon: 'actions-database-export' },
        ]];

    return html`
      <div class="ctb-menu" role="menu" @keydown=${this.onMenuKeyDown}>
        ${groups.map((items, index) => html`
          ${index > 0 ? html`<hr role="separator">` : nothing}
          ${items.map((item) => html`
            <button type="button" role="menuitem" class=${item.danger ? 'is-danger' : ''} @click=${() => this.select(item.action)}>
              <typo3-backend-icon identifier=${item.icon} size="small"></typo3-backend-icon>
              <span>${item.label}</span>
              ${item.shortcut ? html`<kbd>${item.shortcut}</kbd>` : nothing}
            </button>
          `)}
        `)}
      </div>
    `;
  }

  private onMenuKeyDown(e: KeyboardEvent): void {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') {
      return;
    }
    e.preventDefault();
    const buttons = Array.from(this.querySelectorAll<HTMLButtonElement>('.ctb-menu button'));
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next = e.key === 'ArrowDown' ? (index + 1) % buttons.length : (index - 1 + buttons.length) % buttons.length;
    buttons[next]?.focus();
  }

  private select(action: NodeAction): void {
    this.dispatchEvent(new CustomEvent('ctb-menu-select', { detail: { action }, bubbles: true }));
  }

  private close(): void {
    this.dispatchEvent(new CustomEvent('ctb-menu-close', { bubbles: true }));
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'ctb-context-menu': ContextMenuElement;
  }
}
