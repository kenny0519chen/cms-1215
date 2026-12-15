import { Routes } from '@angular/router';

export const partnersRoutes: Routes = [
  {
    path: '',
    title: '合作廠商 Partner',
    loadComponent: () => import('./partner-list/partner-list').then((m) => m.PartnerList),
  },
  {
    path: 'new',
    title: '新增合作廠商',
    loadComponent: () => import('./partner-form/partner-form').then((m) => m.PartnerForm),
  },
  {
    path: ':id',
    title: '檢視合作廠商',
    loadComponent: () => import('./partner-detail/partner-detail').then((m) => m.PartnerDetail),
  },
  {
    path: ':id/edit',
    title: '編輯合作廠商',
    loadComponent: () => import('./partner-form/partner-form').then((m) => m.PartnerForm),
  },
];
