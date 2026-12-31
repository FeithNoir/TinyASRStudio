export type AlertTone = 'error' | 'warning' | 'info' | 'success';

export interface AlertRequest {
  title: string;
  message: string;
  tone?: AlertTone;
  confirmLabel?: string;
  cancelLabel?: string;
}

export interface ActiveAlert extends Required<Pick<AlertRequest, 'title' | 'message' | 'tone' | 'confirmLabel'>> {
  cancelLabel: string | null;
}
