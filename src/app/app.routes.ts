import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () => import('../pages/studio/studio.page').then((m) => m.StudioPage),
  },
  { path: '**', redirectTo: '' },
];
