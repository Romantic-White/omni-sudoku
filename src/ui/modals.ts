/**
 * Custom themed modal, confirm dialog, and toast notification system.
 * Strictly zero native alert / confirm / prompt / HTML title attributes.
 */

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  danger?: boolean;
}

export class ModalManager {
  private modalRoot: HTMLElement;
  private toastRoot: HTMLElement;
  private toastTimer: number | null = null;
  private currentClose: (() => void) | null = null;

  constructor(parent: HTMLElement) {
    this.modalRoot = document.createElement('div');
    this.modalRoot.className = 'omni-modal-layer';
    this.modalRoot.setAttribute('aria-hidden', 'true');
    parent.appendChild(this.modalRoot);

    this.toastRoot = document.createElement('div');
    this.toastRoot.className = 'omni-toast-layer';
    parent.appendChild(this.toastRoot);

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.currentClose) {
        this.currentClose();
      }
    });
  }

  toast(message: string, tone: 'info' | 'success' | 'warn' | 'error' = 'info', ms: number = 2400): void {
    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }
    this.toastRoot.innerHTML = '';
    const el = document.createElement('div');
    el.className = `omni-toast tone-${tone}`;
    el.textContent = message;
    this.toastRoot.appendChild(el);
    requestAnimationFrame(() => el.classList.add('visible'));

    this.toastTimer = window.setTimeout(() => {
      el.classList.remove('visible');
      window.setTimeout(() => {
        if (el.parentNode === this.toastRoot) {
          this.toastRoot.removeChild(el);
        }
      }, 220);
      this.toastTimer = null;
    }, ms);
  }

  close(): void {
    if (this.currentClose) {
      const fn = this.currentClose;
      this.currentClose = null;
      fn();
    }
  }

  openCustom(options: {
    title: string;
    subtitle?: string;
    wide?: boolean;
    body: HTMLElement;
    footer?: HTMLElement;
    onClose?: () => void;
  }): () => void {
    this.close();

    const backdrop = document.createElement('div');
    backdrop.className = 'omni-modal-backdrop';

    const dialog = document.createElement('div');
    dialog.className = `omni-modal-dialog${options.wide ? ' wide' : ''}`;
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');

    const header = document.createElement('div');
    header.className = 'omni-modal-header';

    const titleWrap = document.createElement('div');
    const h = document.createElement('h3');
    h.className = 'omni-modal-title';
    h.textContent = options.title;
    titleWrap.appendChild(h);
    if (options.subtitle) {
      const sub = document.createElement('div');
      sub.className = 'omni-modal-subtitle';
      sub.textContent = options.subtitle;
      titleWrap.appendChild(sub);
    }

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'omni-icon-btn modal-close-btn';
    closeBtn.setAttribute('aria-label', '关闭弹窗');
    closeBtn.textContent = '✕';

    header.appendChild(titleWrap);
    header.appendChild(closeBtn);

    const bodyWrap = document.createElement('div');
    bodyWrap.className = 'omni-modal-body';
    bodyWrap.appendChild(options.body);

    dialog.appendChild(header);
    dialog.appendChild(bodyWrap);

    if (options.footer) {
      const footerWrap = document.createElement('div');
      footerWrap.className = 'omni-modal-footer';
      footerWrap.appendChild(options.footer);
      dialog.appendChild(footerWrap);
    }

    backdrop.appendChild(dialog);
    this.modalRoot.innerHTML = '';
    this.modalRoot.appendChild(backdrop);
    this.modalRoot.setAttribute('aria-hidden', 'false');
    requestAnimationFrame(() => backdrop.classList.add('open'));

    const doClose = (): void => {
      if (this.currentClose === doClose) {
        this.currentClose = null;
      }
      backdrop.classList.remove('open');
      this.modalRoot.setAttribute('aria-hidden', 'true');
      window.setTimeout(() => {
        if (backdrop.parentNode === this.modalRoot) {
          this.modalRoot.removeChild(backdrop);
        }
      }, 180);
      options.onClose?.();
    };

    this.currentClose = doClose;
    closeBtn.addEventListener('click', doClose);
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) doClose();
    });

    return doClose;
  }

  askConfirm(options: ConfirmOptions): Promise<boolean> {
    return new Promise((resolve) => {
      let settled = false;
      const finish = (val: boolean): void => {
        if (settled) return;
        settled = true;
        resolve(val);
      };

      const body = document.createElement('p');
      body.className = 'omni-confirm-msg';
      body.textContent = options.message;

      const footer = document.createElement('div');
      footer.className = 'omni-modal-actions';

      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'omni-btn ghost';
      cancelBtn.textContent = options.cancelText ?? '取消';

      const okBtn = document.createElement('button');
      okBtn.type = 'button';
      okBtn.className = `omni-btn ${options.danger ? 'danger' : 'primary'}`;
      okBtn.textContent = options.confirmText ?? '确认';

      footer.appendChild(cancelBtn);
      footer.appendChild(okBtn);

      const close = this.openCustom({
        title: options.title,
        body,
        footer,
        onClose: () => finish(false),
      });

      cancelBtn.addEventListener('click', () => {
        finish(false);
        close();
      });
      okBtn.addEventListener('click', () => {
        finish(true);
        close();
      });
    });
  }
}
