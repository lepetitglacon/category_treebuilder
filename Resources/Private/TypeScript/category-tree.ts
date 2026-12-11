import { html, LitElement, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import '@typo3/backend/element/icon-element.js';
import type { CategoryNode, DropPosition, NodeAction, TreeEventMap } from './types.js';
import { t } from './lang.js';

interface IndexEntry {
  node: CategoryNode;
  parent: CategoryNode | null;
  depth: number;
}

/**
 * Renders the category tree. Stateless regarding data: every change is emitted as an event
 * (see TreeEventMap) and applied by <ctb-app>, which passes the new tree back.
 */
@customElement('ctb-tree')
export class CategoryTreeElement extends LitElement {
  @property({ attribute: false }) root: CategoryNode | null = null;
  @property({ attribute: false }) expanded: Set<number> = new Set([0]);
  @property({ type: Number }) selected = 0;
  @property({ type: Number }) renaming: number | null = null;
  @property() filter = '';
  @property({ type: Boolean }) showHidden = true;
  @property({ type: Boolean }) canEdit = false;

  @state() private drop: { uid: number; position: DropPosition } | null = null;
  @state() private dragging: number | null = null;

  private index = new Map<number, IndexEntry>();

  protected override createRenderRoot(): HTMLElement {
    return this;
  }

  /** Focus the tree container (keyboard navigation). */
  override focus(): void {
    this.querySelector<HTMLElement>('.ctb-tree')?.focus({ preventScroll: true });
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    if (changed.has('root')) {
      this.index.clear();
      if (this.root) {
        this.indexNode(this.root, null, 0);
      }
    }
  }

  protected override updated(changed: PropertyValues<this>): void {
    if (changed.has('renaming') && this.renaming !== null) {
      const input = this.querySelector<HTMLInputElement>('.ctb-rename');
      input?.focus();
      input?.select();
    }
    if (changed.has('selected')) {
      this.querySelector('.ctb-row.is-selected')?.scrollIntoView({ block: 'nearest' });
    }
  }

  protected override render(): TemplateResult | typeof nothing {
    if (!this.root) {
      return nothing;
    }
    const hasVisible = this.root.children.some((child) => this.isVisible(child));
    return html`
      <ul class="ctb-tree" role="tree" tabindex="0" aria-label=${t('tree.root')}
          @keydown=${this.onKeyDown}
          @dragover=${this.onDragOver} @dragleave=${this.onDragLeave} @drop=${this.onDrop}>
        ${this.renderNode(this.root, 0)}
      </ul>
      ${!hasVisible
        ? html`<p class="ctb-empty">${this.filter ? t('tree.noMatch', this.filter) : t('tree.empty')}</p>`
        : nothing}
    `;
  }

  private renderNode(node: CategoryNode, depth: number): TemplateResult {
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

    return html`
      <li role="treeitem" aria-selected=${node.uid === this.selected ? 'true' : 'false'}
          aria-expanded=${children.length ? String(open) : nothing}>
        <div class=${classes} data-uid=${node.uid} style="--ctb-depth: ${depth}"
             draggable=${this.canEdit && !isRoot && this.renaming === null ? 'true' : 'false'}
             @click=${(e: MouseEvent) => this.onRowClick(e, node)}
             @dblclick=${(e: MouseEvent) => this.onRowDblClick(e, node)}
             @contextmenu=${(e: MouseEvent) => this.onContextMenu(e, node)}
             @dragstart=${(e: DragEvent) => this.onDragStart(e, node)}
             @dragend=${this.onDragEnd}>
          <span class="ctb-guides" aria-hidden="true">${Array.from({ length: depth }, () => html`<span class="ctb-guide"></span>`)}</span>
          <button type="button" tabindex="-1" class="ctb-toggle ${children.length ? '' : 'is-empty'} ${open ? '' : 'is-closed'}"
                  aria-hidden="true" @click=${(e: MouseEvent) => this.onToggleClick(e, node)}>
            <typo3-backend-icon identifier="actions-chevron-down" size="small"></typo3-backend-icon>
          </button>
          <typo3-backend-icon class="ctb-icon" size="small"
                              identifier=${isRoot ? 'apps-pagetree-folder-root' : 'mimetypes-x-sys_category'}
                              overlay=${node.hidden ? 'overlay-hidden' : nothing}></typo3-backend-icon>
          ${this.renaming === node.uid ? this.renderRenameInput(node) : html`<span class="ctb-title">${this.highlight(isRoot ? t('tree.root') : node.title)}</span>`}
          <span class="ctb-meta">
            ${node.orphan ? html`<span class="badge badge-warning" title=${t('tree.orphan')}>${t('tree.orphan')}</span>` : nothing}
            ${node.hidden ? html`<span>${t('tree.hidden')}</span>` : nothing}
            ${children.length && !open ? html`<span class="ctb-count">${this.countDescendants(node)}</span>` : nothing}
            ${!isRoot && node.uid > 0 ? html`<span class="ctb-uid">#${node.uid}</span>` : nothing}
            ${!isRoot && node.uid > 0
              ? html`<button type="button" tabindex="-1" class="ctb-kebab" title="…"
                        @click=${(e: MouseEvent) => this.onKebabClick(e, node)}>
                  <typo3-backend-icon identifier="actions-menu-alternative" size="small"></typo3-backend-icon>
                </button>`
              : nothing}
          </span>
        </div>
        ${children.length && open
          ? html`<ul role="group">${repeat(children, (child) => child.uid, (child) => this.renderNode(child, depth + 1))}</ul>`
          : nothing}
      </li>
    `;
  }

  private renderRenameInput(node: CategoryNode): TemplateResult {
    return html`<input class="form-control form-control-sm ctb-rename" .value=${node.title} maxlength="255"
                       aria-label=${t('menu.rename')}
                       @click=${(e: Event) => e.stopPropagation()}
                       @keydown=${(e: KeyboardEvent) => this.onRenameKeyDown(e, node)}
                       @blur=${(e: FocusEvent) => this.commitRename(node, (e.target as HTMLInputElement).value)}>`;
  }

  /* ---------------------------------------------------------------- helpers */

  private indexNode(node: CategoryNode, parent: CategoryNode | null, depth: number): void {
    this.index.set(node.uid, { node, parent, depth });
    node.children.forEach((child) => this.indexNode(child, node, depth + 1));
  }

  private nodeMatches(node: CategoryNode): boolean {
    return !this.filter || node.title.toLowerCase().includes(this.filter.toLowerCase());
  }

  private subtreeMatches(node: CategoryNode): boolean {
    return this.nodeMatches(node) || node.children.some((child) => this.subtreeMatches(child));
  }

  private isVisible(node: CategoryNode): boolean {
    return (this.showHidden || !node.hidden) && this.subtreeMatches(node);
  }

  private isOpen(node: CategoryNode): boolean {
    return this.expanded.has(node.uid) || (this.filter !== '' && node.children.some((child) => this.subtreeMatches(child)));
  }

  private countDescendants(node: CategoryNode): number {
    return node.children.reduce((sum, child) => sum + 1 + this.countDescendants(child), 0);
  }

  private highlight(title: string): TemplateResult | string {
    if (!this.filter) {
      return title;
    }
    const position = title.toLowerCase().indexOf(this.filter.toLowerCase());
    if (position < 0) {
      return title;
    }
    const end = position + this.filter.length;
    return html`${title.slice(0, position)}<mark>${title.slice(position, end)}</mark>${title.slice(end)}`;
  }

  /** Rows in display order, for keyboard navigation. */
  private visibleRows(): number[] {
    return Array.from(this.querySelectorAll<HTMLElement>('.ctb-row')).map((row) => Number(row.dataset.uid));
  }

  private isDescendantOrSelf(ancestorUid: number, uid: number): boolean {
    for (let entry = this.index.get(uid); entry; entry = entry.parent ? this.index.get(entry.parent.uid) : undefined) {
      if (entry.node.uid === ancestorUid) {
        return true;
      }
    }
    return false;
  }

  private emit<K extends keyof TreeEventMap>(name: K, detail: TreeEventMap[K]): void {
    this.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true }));
  }

  private action(action: NodeAction, uid: number, x?: number, y?: number): void {
    this.emit('ctb-action', { action, uid, x, y });
  }

  /* ---------------------------------------------------------------- mouse */

  private onRowClick(e: MouseEvent, node: CategoryNode): void {
    if ((e.target as HTMLElement).closest('.ctb-rename')) {
      return;
    }
    this.emit('ctb-select', { uid: node.uid });
    this.focus();
  }

  private onRowDblClick(e: MouseEvent, node: CategoryNode): void {
    if (node.uid > 0 && this.canEdit && !(e.target as HTMLElement).closest('.ctb-toggle, .ctb-kebab, .ctb-rename')) {
      this.action('rename', node.uid);
    }
  }

  private onToggleClick(e: MouseEvent, node: CategoryNode): void {
    e.stopPropagation();
    this.toggle(node.uid);
  }

  private onKebabClick(e: MouseEvent, node: CategoryNode): void {
    e.stopPropagation();
    this.emit('ctb-select', { uid: node.uid });
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    this.action('context-menu', node.uid, rect.right, rect.bottom + 4);
  }

  private onContextMenu(e: MouseEvent, node: CategoryNode): void {
    if (node.uid <= 0) {
      return;
    }
    e.preventDefault();
    this.emit('ctb-select', { uid: node.uid });
    this.action('context-menu', node.uid, e.clientX, e.clientY);
  }

  private toggle(uid: number, open?: boolean): void {
    const expanded = new Set(this.expanded);
    const shouldOpen = open ?? !expanded.has(uid);
    shouldOpen ? expanded.add(uid) : expanded.delete(uid);
    this.dispatchEvent(new CustomEvent('ctb-expanded', { detail: { expanded }, bubbles: true }));
  }

  /* ---------------------------------------------------------------- rename */

  private onRenameKeyDown(e: KeyboardEvent, node: CategoryNode): void {
    e.stopPropagation();
    if (e.key === 'Enter') {
      e.preventDefault();
      this.commitRename(node, (e.target as HTMLInputElement).value);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      this.emit('ctb-rename', { uid: node.uid, title: '' });
      this.focus();
    }
  }

  private commitRename(node: CategoryNode, value: string): void {
    if (this.renaming !== node.uid) {
      return; // already committed (Enter, then blur)
    }
    this.emit('ctb-rename', { uid: node.uid, title: value.trim() });
    requestAnimationFrame(() => this.focus());
  }

  /* ---------------------------------------------------------------- keyboard */

  private onKeyDown(e: KeyboardEvent): void {
    if (this.renaming !== null || (e.target as HTMLElement).closest('input')) {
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
        if (position < rows.length - 1) this.emit('ctb-select', { uid: rows[position + 1] });
        break;
      case 'ArrowUp':
        if (position > 0) this.emit('ctb-select', { uid: rows[position - 1] });
        break;
      case 'ArrowRight':
        if (hasChildren && !this.isOpen(node)) this.toggle(node.uid, true);
        else if (hasChildren) this.emit('ctb-select', { uid: rows[position + 1] });
        break;
      case 'ArrowLeft':
        if (hasChildren && this.isOpen(node) && node.uid !== 0) this.toggle(node.uid, false);
        else if (entry.parent) this.emit('ctb-select', { uid: entry.parent.uid });
        break;
      case 'Home':
        this.emit('ctb-select', { uid: rows[0] });
        break;
      case 'End':
        this.emit('ctb-select', { uid: rows[rows.length - 1] });
        break;
      case 'F2':
        if (node.uid > 0 && this.canEdit) this.action('rename', node.uid);
        break;
      case 'Enter':
        if (this.canEdit) this.action(node.uid === 0 ? 'create-child' : 'create-sibling', node.uid);
        break;
      case 'Insert':
        if (this.canEdit) this.action('create-child', node.uid);
        break;
      case 'Delete':
        if (node.uid > 0 && this.canEdit) this.action('delete', node.uid);
        break;
      case 'ContextMenu': {
        const row = this.querySelector('.ctb-row.is-selected')?.getBoundingClientRect();
        if (row && node.uid > 0) this.action('context-menu', node.uid, row.left + 40, row.bottom);
        break;
      }
      default:
        return;
    }
    e.preventDefault();
  }

  /* ---------------------------------------------------------------- drag & drop */

  private onDragStart(e: DragEvent, node: CategoryNode): void {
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

  private onDragEnd(): void {
    this.dragging = null;
    this.drop = null;
  }

  private onDragOver(e: DragEvent): void {
    if (this.dragging === null) {
      return;
    }
    const row = (e.target as HTMLElement).closest<HTMLElement>('.ctb-row');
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
    const position: DropPosition = targetUid === 0 ? 'inside' : ratio < 0.3 ? 'before' : ratio > 0.7 ? 'after' : 'inside';
    if (this.drop?.uid !== targetUid || this.drop.position !== position) {
      this.drop = { uid: targetUid, position };
    }
  }

  private onDragLeave(e: DragEvent): void {
    if (!this.contains(e.relatedTarget as Node | null)) {
      this.drop = null;
    }
  }

  private onDrop(e: DragEvent): void {
    e.preventDefault();
    const drop = this.drop;
    const uid = this.dragging;
    this.drop = null;
    this.dragging = null;
    if (drop && uid !== null) {
      this.emit('ctb-move', { uid, target: drop.uid, position: drop.position });
    }
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'ctb-tree': CategoryTreeElement;
  }
}
