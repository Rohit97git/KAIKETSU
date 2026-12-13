import { Injectable, inject } from '@angular/core';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ApiError } from '../api/api-error';

export interface ConfirmOptions {
  header: string;
  message: string;
  acceptLabel?: string;
  /** Styles the accept button as destructive. */
  danger?: boolean;
}

/** Toasts and confirmation dialogs, so components never touch PrimeNG services directly. */
@Injectable({ providedIn: 'root' })
export class NotifyService {
  private readonly messages = inject(MessageService);
  private readonly confirmation = inject(ConfirmationService);

  success(detail: string, summary = 'Done'): void {
    this.messages.add({ severity: 'success', summary, detail, life: 3500 });
  }

  info(detail: string, summary = 'Note'): void {
    this.messages.add({ severity: 'info', summary, detail, life: 5000 });
  }

  /** Shows any error; ApiErrors get their user-facing message and request id. */
  error(error: unknown, summary = 'Something went wrong'): void {
    const apiError = ApiError.from(error);
    const reference = apiError.requestId ? ` (ref ${apiError.requestId.slice(0, 8)})` : '';
    this.messages.add({ severity: 'error', summary, detail: apiError.userMessage + reference, life: 7000 });
  }

  confirm(options: ConfirmOptions): Promise<boolean> {
    return new Promise((resolve) => {
      this.confirmation.confirm({
        header: options.header,
        message: options.message,
        icon: options.danger ? 'pi pi-exclamation-triangle' : 'pi pi-question-circle',
        acceptLabel: options.acceptLabel ?? 'Confirm',
        rejectLabel: 'Cancel',
        acceptButtonProps: { severity: options.danger ? 'danger' : 'primary', label: options.acceptLabel ?? 'Confirm' },
        rejectButtonProps: { severity: 'secondary', outlined: true, label: 'Cancel' },
        accept: () => resolve(true),
        reject: () => resolve(false),
      });
    });
  }
}
