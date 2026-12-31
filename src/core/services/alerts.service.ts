import { Injectable, signal } from '@angular/core';
import type { ActiveAlert, AlertRequest, AlertTone } from '../models/alert.model';

@Injectable({ providedIn: 'root' })
export class AlertsService {
  readonly current = signal<ActiveAlert | null>(null);

  #resolver: ((value: boolean) => void) | null = null;

  error(message: string, title = 'Something went wrong'): Promise<boolean> {
    return this.open({ title, message, tone: 'error', confirmLabel: 'Close' });
  }

  warning(message: string, title = 'Check this action'): Promise<boolean> {
    return this.open({ title, message, tone: 'warning', confirmLabel: 'Close' });
  }

  info(message: string, title = 'Notice'): Promise<boolean> {
    return this.open({ title, message, tone: 'info', confirmLabel: 'Close' });
  }

  success(message: string, title = 'Done'): Promise<boolean> {
    return this.open({ title, message, tone: 'success', confirmLabel: 'Close' });
  }

  confirm(request: AlertRequest): Promise<boolean> {
    return this.open({
      title: request.title,
      message: request.message,
      tone: request.tone ?? 'warning',
      confirmLabel: request.confirmLabel ?? 'Continue',
      cancelLabel: request.cancelLabel ?? 'Cancel',
    });
  }

  open(request: AlertRequest): Promise<boolean> {
    this.#settle(false);
    const tone: AlertTone = request.tone ?? 'info';
    this.current.set({
      title: request.title,
      message: request.message,
      tone,
      confirmLabel: request.confirmLabel ?? 'Close',
      cancelLabel: request.cancelLabel ?? null,
    });
    return new Promise((resolve) => {
      this.#resolver = resolve;
    });
  }

  close(confirmed: boolean): void {
    this.current.set(null);
    this.#settle(confirmed);
  }

  #settle(value: boolean): void {
    const resolve = this.#resolver;
    this.#resolver = null;
    resolve?.(value);
  }
}
