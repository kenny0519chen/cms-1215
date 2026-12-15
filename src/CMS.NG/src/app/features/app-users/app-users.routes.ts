import { Routes } from '@angular/router';

export const appUsersRoutes: Routes = [
  {
    path: '',
    title: '使用者 AppUser',
    loadComponent: () => import('./app-user-list/app-user-list').then((m) => m.AppUserList),
  },
  {
    path: 'new',
    title: '新增使用者',
    loadComponent: () => import('./app-user-form/app-user-form').then((m) => m.AppUserForm),
  },
  {
    path: ':id',
    title: '檢視使用者',
    loadComponent: () => import('./app-user-detail/app-user-detail').then((m) => m.AppUserDetail),
  },
  {
    path: ':id/edit',
    title: '編輯使用者',
    loadComponent: () => import('./app-user-form/app-user-form').then((m) => m.AppUserForm),
  },
];
