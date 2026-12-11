var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
import { html, LitElement, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import '@typo3/backend/element/icon-element.js';
import { parseTextTree } from './text-tree.js';
import { t } from './lang.js';
/**
 * Content of the "Import text" modal: textarea + live preview of the resulting tree.
 * The modal buttons (owned by <ctb-app>) read `text`, `position` and `isValid`.
 * Emits `ctb-import-change` whenever the validity or the item count changes.
 */
let TextImportElement = class TextImportElement extends LitElement {
    constructor() {
        super(...arguments);
        this.targetTitle = '';
        this.allowAfter = true;
        this.indentSpaces = 4;
        this.position = 'inside';
        this.text = '';
    }
    createRenderRoot() {
        return this;
    }
    get itemCount() {
        return parseTextTree(this.text, this.indentSpaces).items.length;
    }
    get isValid() {
        const { items, errors } = parseTextTree(this.text, this.indentSpaces);
        return items.length > 0 && errors.length === 0;
    }
    firstUpdated() {
        requestAnimationFrame(() => this.querySelector('textarea')?.focus());
    }
    render() {
        const { items, errors } = parseTextTree(this.text, this.indentSpaces);
        return html `
      <div class="ctb-import">
        <div class="ctb-import-editor">
          <div class="ctb-import-target">
            <span>${t('import.insert')}</span>
            <div class="btn-group btn-group-sm" role="group">
              <button type="button" class="btn ${this.position === 'inside' ? 'btn-primary' : 'btn-default'}"
                      @click=${() => this.setPosition('inside')}>${t('import.inside')}</button>
              <button type="button" class="btn ${this.position === 'after' ? 'btn-primary' : 'btn-default'}"
                      ?disabled=${!this.allowAfter} @click=${() => this.setPosition('after')}>${t('import.after')}</button>
            </div>
            <strong>« ${this.targetTitle} »</strong>
          </div>
          <label class="form-label ctb-muted" for="ctb-import-text">${t('import.help', this.indentSpaces)}</label>
          <textarea id="ctb-import-text" class="form-control ctb-import-textarea" spellcheck="false"
                    .value=${this.text} @input=${this.onInput} @keydown=${this.onKeyDown}></textarea>
        </div>
        <div class="ctb-import-preview">
          <div class="ctb-import-preview-head">
            <span>${t('import.preview')}</span>
            <span>${t('import.count', items.length)}</span>
          </div>
          ${errors.map((error) => html `
            <div class="callout callout-danger ctb-import-error">
              <typo3-backend-icon identifier="actions-exclamation-triangle-alt" size="small"></typo3-backend-icon>
              ${t(error.key, ...error.args)}
            </div>`)}
          <ul class="ctb-import-items">
            ${items.map((item) => html `
              <li style="--ctb-depth: ${item.depth}">
                <typo3-backend-icon identifier="mimetypes-x-sys_category" size="small"></typo3-backend-icon>
                <span>${item.title}</span>
              </li>`)}
          </ul>
          ${items.length === 0 && errors.length === 0 ? html `<p class="ctb-muted">—</p>` : nothing}
        </div>
      </div>
    `;
    }
    setPosition(position) {
        this.position = position;
    }
    onInput(e) {
        this.text = e.target.value;
        this.notify();
    }
    /**
     * Tab inserts a tab character instead of moving the focus; Shift+Tab removes one.
     * Enter keeps the indentation of the current line (like a code editor).
     */
    onKeyDown(e) {
        if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
            const textarea = e.target;
            const lineStart = textarea.value.lastIndexOf('\n', textarea.selectionStart - 1) + 1;
            const indent = /^[\t ]*/.exec(textarea.value.slice(lineStart))?.[0] ?? '';
            e.preventDefault();
            textarea.setRangeText('\n' + indent, textarea.selectionStart, textarea.selectionEnd, 'end');
            this.text = textarea.value;
            this.notify();
            return;
        }
        if (e.key !== 'Tab') {
            return;
        }
        e.preventDefault();
        const textarea = e.target;
        const { selectionStart: start, selectionEnd: end, value } = textarea;
        const lineStart = value.lastIndexOf('\n', start - 1) + 1;
        if (e.shiftKey) {
            if (value[lineStart] === '\t') {
                textarea.setRangeText('', lineStart, lineStart + 1, 'preserve');
                textarea.setSelectionRange(Math.max(lineStart, start - 1), Math.max(lineStart, end - 1));
            }
        }
        else if (start !== end && value.slice(start, end).includes('\n')) {
            // indent every selected line
            const block = value.slice(lineStart, end).replace(/^/gm, '\t');
            textarea.setRangeText(block, lineStart, end, 'select');
        }
        else {
            textarea.setRangeText('\t', start, end, 'end');
        }
        this.text = textarea.value;
        this.notify();
    }
    notify() {
        this.dispatchEvent(new CustomEvent('ctb-import-change', { detail: { valid: this.isValid, count: this.itemCount }, bubbles: true }));
    }
};
__decorate([
    property()
], TextImportElement.prototype, "targetTitle", void 0);
__decorate([
    property({ type: Boolean })
], TextImportElement.prototype, "allowAfter", void 0);
__decorate([
    property({ type: Number })
], TextImportElement.prototype, "indentSpaces", void 0);
__decorate([
    property()
], TextImportElement.prototype, "position", void 0);
__decorate([
    state()
], TextImportElement.prototype, "text", void 0);
TextImportElement = __decorate([
    customElement('ctb-text-import')
], TextImportElement);
export { TextImportElement };
