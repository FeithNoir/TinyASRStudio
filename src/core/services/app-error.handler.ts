import { ErrorHandler, Injectable, inject } from '@angular/core';
import { AlertsService } from './alerts.service';

@Injectable()
export class AppErrorHandler implements ErrorHandler {
  readonly #alerts = inject(AlertsService);

  handleError(error: unknown): void {
    const message = error instanceof Error ? error.message : 'An unexpected application error occurred.';
    console.error(error);
    if (typeof window !== 'undefined') {
      void this.#alerts.error(message, 'Unexpected error');
    }
  }
}
