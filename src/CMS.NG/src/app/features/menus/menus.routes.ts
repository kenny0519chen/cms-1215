import { Routes } from '@angular/router';

export const menusRoutes: Routes = [
  {
    path: '',
    title: '選單管理 Menu',
    loadComponent: () => import('./menu-editor/menu-editor').then((m) => m.MenuEditor),
  },
  {
    path: 'groups/new',
    title: '新增選單群組',
    loadComponent: () => import('./menu-group-form/menu-group-form').then((m) => m.MenuGroupForm),
  },
  {
    path: 'groups/:id/edit',
    title: '編輯選單群組',
    loadComponent: () => import('./menu-group-form/menu-group-form').then((m) => m.MenuGroupForm),
  },
  {
    path: 'items/new',
    title: '新增選單項目',
    loadComponent: () => import('./menu-item-form/menu-item-form').then((m) => m.MenuItemForm),
  },
  {
    path: 'items/:id/edit',
    title: '編輯選單項目',
    loadComponent: () => import('./menu-item-form/menu-item-form').then((m) => m.MenuItemForm),
  },
];
