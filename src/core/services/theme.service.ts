import { Injectable, signal } from '@angular/core';

export type ThemeName = 'light' | 'dark';

const STORAGE_KEY = 'tinyasr-theme';

@Injectable({ providedIn: 'root' })
export class ThemeService {
  readonly theme = signal<ThemeName>('light');
  readonly reduceMotion = signal(false);

  constructor() {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const stored = window.localStorage.getItem(STORAGE_KEY);
    const preferredDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    this.theme.set(stored === 'dark' || stored === 'light' ? stored : preferredDark ? 'dark' : 'light');
    this.reduceMotion.set(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    this.#apply();
  }

  toggle(): void {
    this.theme.set(this.theme() === 'dark' ? 'light' : 'dark');
    this.#persist();
    this.#apply();
  }

  setReduceMotion(value: boolean): void {
    this.reduceMotion.set(value);
    this.#apply();
  }

  #persist(): void {
    try {
      window.localStorage.setItem(STORAGE_KEY, this.theme());
    } catch {
      // Preference storage can fail in private mode; the session theme still applies.
    }
  }

  #apply(): void {
    if (typeof document === 'undefined') {
      return;
    }
    document.documentElement.dataset['theme'] = this.theme();
    document.documentElement.dataset['reduceMotion'] = this.reduceMotion() ? 'true' : 'false';
  }
}
