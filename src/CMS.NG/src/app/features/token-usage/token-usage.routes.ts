import { Routes } from '@angular/router';

export const tokenUsageRoutes: Routes = [
  {
    path: '',
    title: 'Token 用量',
    loadComponent: () => import('./token-usage-list/token-usage-list').then((m) => m.TokenUsageList),
  },
];
