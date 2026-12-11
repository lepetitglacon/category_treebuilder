/**
 * Minimal declarations of the TYPO3 backend modules used by this extension.
 * Only what is actually used is declared: keep it small, it has to follow core changes by hand.
 */
declare module '@typo3/core/ajax/ajax-response.js' {
  export class AjaxResponse {
    readonly response: Response;
    resolve<T = unknown>(expectedType?: string): Promise<T>;
  }
}

declare module '@typo3/core/ajax/ajax-request.js' {
  import { AjaxResponse } from '@typo3/core/ajax/ajax-response.js';
  export default class AjaxRequest {
    constructor(url: string);
    withQueryArguments(data: Record<string, string | number>): AjaxRequest;
    get(init?: RequestInit): Promise<AjaxResponse>;
    post(data: Record<string, unknown> | string | FormData, init?: RequestInit): Promise<AjaxResponse>;
  }
}

declare module '@typo3/backend/action-button/immediate-action.js' {
  export default class ImmediateAction {
    constructor(callback: () => void | Promise<void>);
  }
}

declare module '@typo3/backend/notification.js' {
  import ImmediateAction from '@typo3/backend/action-button/immediate-action.js';
  interface NotificationAction { label: string; action: ImmediateAction }
  type Notify = (title: string, message?: string, duration?: number, actions?: NotificationAction[]) => void;
  const Notification: { success: Notify; info: Notify; warning: Notify; error: Notify };
  export default Notification;
}

declare module '@typo3/backend/severity.js' {
  const Severity: { notice: number; info: number; ok: number; warning: number; error: number };
  export default Severity;
}

declare module '@typo3/backend/modal.js' {
  import type { TemplateResult } from 'lit';
  export class ModalElement extends HTMLElement {
    hideModal(): void;
  }
  export interface ModalButton {
    text: string;
    name?: string;
    active?: boolean;
    btnClass?: string;
    trigger?: (event: Event, modal: ModalElement) => void;
  }
  export enum Sizes { small = 'small', default = 'default', medium = 'medium', large = 'large', full = 'full' }
  const Modal: {
    confirm(title: string, content: string | TemplateResult | HTMLElement, severity?: number, buttons?: ModalButton[]): ModalElement;
    advanced(configuration: {
      title: string;
      content: string | TemplateResult | HTMLElement;
      severity?: number;
      size?: Sizes | string;
      buttons?: ModalButton[];
      staticBackdrop?: boolean;
      callback?: (modal: ModalElement) => void;
    }): ModalElement;
    dismiss(): void;
  };
  export default Modal;
}

declare module '@typo3/backend/element/spinner-element.js' {
  export class SpinnerElement extends HTMLElement {}
}

declare module '@typo3/backend/element/icon-element.js' {
  export class IconElement extends HTMLElement {}
}

interface Window {
  TYPO3: {
    lang: Record<string, string>;
    settings: { ajaxUrls: Record<string, string> };
  };
}
