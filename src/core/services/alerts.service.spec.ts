import { TestBed } from '@angular/core/testing';
import { AlertsService } from './alerts.service';

describe('AlertsService', () => {
  it('opens an error alert and resolves when closed', async () => {
    const alerts = TestBed.inject(AlertsService);
    const pending = alerts.error('Microphone permission was denied.');
    expect(alerts.current()?.tone).toBe('error');
    expect(alerts.current()?.message).toContain('Microphone');
    alerts.close(true);
    await expect(pending).resolves.toBe(true);
    expect(alerts.current()).toBeNull();
  });

  it('resolves confirm as false when cancelled', async () => {
    const alerts = TestBed.inject(AlertsService);
    const pending = alerts.confirm({
      title: 'Stop dictation',
      message: 'Leave live mode and discard the open phrase?',
    });
    alerts.close(false);
    await expect(pending).resolves.toBe(false);
  });
});
