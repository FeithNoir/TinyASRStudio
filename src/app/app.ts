import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { AlertsService } from '../core/services/alerts.service';
import { ThemeService } from '../core/services/theme.service';
import { AlertModalComponent } from '../shared/components/alert-modal/alert-modal.component';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, AlertModalComponent],
  templateUrl: './app.html',
  styleUrl: './app.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  readonly theme = inject(ThemeService);
  readonly alerts = inject(AlertsService);
}
