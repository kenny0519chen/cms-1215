import { Routes } from '@angular/router';

export const publishStatusesRoutes: Routes = [
  {
    path: '',
    title: '發布狀態 PublishStatus',
    loadComponent: () => import('./publish-status-list/publish-status-list').then((m) => m.PublishStatusList),
  },
  {
    path: 'new',
    title: '新增發布狀態',
    loadComponent: () => import('./publish-status-form/publish-status-form').then((m) => m.PublishStatusForm),
  },
  {
    path: ':id',
    title: '檢視發布狀態',
    loadComponent: () => import('./publish-status-detail/publish-status-detail').then((m) => m.PublishStatusDetail),
  },
  {
    path: ':id/edit',
    title: '編輯發布狀態',
    loadComponent: () => import('./publish-status-form/publish-status-form').then((m) => m.PublishStatusForm),
  },
];
