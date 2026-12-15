import { Routes } from '@angular/router';

export const coursesRoutes: Routes = [
  {
    path: '',
    title: '課程 Course',
    loadComponent: () => import('./course-list/course-list').then((m) => m.CourseList),
  },
  {
    path: 'new',
    title: '新增課程',
    loadComponent: () => import('./course-form/course-form').then((m) => m.CourseForm),
  },
  {
    path: ':id',
    title: '檢視課程',
    loadComponent: () => import('./course-detail/course-detail').then((m) => m.CourseDetail),
  },
  {
    path: ':id/edit',
    title: '編輯課程',
    loadComponent: () => import('./course-form/course-form').then((m) => m.CourseForm),
  },
];
