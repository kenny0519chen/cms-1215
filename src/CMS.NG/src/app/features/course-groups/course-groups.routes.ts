import { Routes } from '@angular/router';

export const courseGroupsRoutes: Routes = [
  {
    path: '',
    title: '課程群組 Course Group',
    loadComponent: () => import('./course-group-list/course-group-list').then((m) => m.CourseGroupList),
  },
  {
    path: 'new',
    title: '新增課程群組',
    loadComponent: () => import('./course-group-form/course-group-form').then((m) => m.CourseGroupForm),
  },
  {
    path: ':id',
    title: '檢視課程群組',
    loadComponent: () => import('./course-group-detail/course-group-detail').then((m) => m.CourseGroupDetail),
  },
  {
    path: ':id/edit',
    title: '編輯課程群組',
    loadComponent: () => import('./course-group-form/course-group-form').then((m) => m.CourseGroupForm),
  },
];
