import { ChangeDetectionStrategy, Component, ElementRef, effect, input, output, viewChild } from '@angular/core';
import type { ActiveAlert } from '../../../core/models/alert.model';

@Component({
  selector: 'app-alert-modal',
  templateUrl: './alert-modal.component.html',
  styleUrl: './alert-modal.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AlertModalComponent {
  readonly alert = input.required<ActiveAlert>();
  readonly closed = output<boolean>();

  readonly dialog = viewChild<ElementRef<HTMLDialogElement>>('dialog');

  constructor() {
    effect(() => {
      const dialog = this.dialog()?.nativeElement;
      const current = this.alert();
      if (!dialog || !current) {
        return;
      }
      if (!dialog.open) {
        dialog.showModal();
      }
      queueMicrotask(() => dialog.querySelector<HTMLButtonElement>('[data-confirm]')?.focus());
    });
  }

  onCancel(event: Event): void {
    event.preventDefault();
    this.closed.emit(false);
  }

  toneLabel(): string {
    const tone = this.alert().tone;
    if (tone === 'error') {
      return 'Error';
    }
    if (tone === 'warning') {
      return 'Warning';
    }
    if (tone === 'success') {
      return 'Success';
    }
    return 'Notice';
  }

  confirm(): void {
    this.closed.emit(true);
  }

  dismiss(): void {
    this.closed.emit(false);
  }
}
