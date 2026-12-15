import { Routes } from '@angular/router';

export const appRolesRoutes: Routes = [
  {
    path: '',
    title: '角色 AppRole',
    loadComponent: () => import('./app-role-list/app-role-list').then((m) => m.AppRoleList),
  },
  {
    path: 'new',
    title: '新增角色',
    loadComponent: () => import('./app-role-form/app-role-form').then((m) => m.AppRoleForm),
  },
  {
    path: ':id',
    title: '檢視角色',
    loadComponent: () => import('./app-role-detail/app-role-detail').then((m) => m.AppRoleDetail),
  },
  {
    path: ':id/edit',
    title: '編輯角色',
    loadComponent: () => import('./app-role-form/app-role-form').then((m) => m.AppRoleForm),
  },
];
