import { Routes } from '@angular/router';

export const menuPermissionsRoutes: Routes = [
  {
    path: '',
    title: '選單授權 Menu Permission',
    loadComponent: () => import('./menu-permissions/menu-permissions').then((m) => m.MenuPermissions),
  },
];
