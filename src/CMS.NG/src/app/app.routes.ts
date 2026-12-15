import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'app-roles' },
  {
    path: 'app-roles',
    loadChildren: () => import('@features/app-roles/app-roles.routes').then((m) => m.appRolesRoutes),
  },
  {
    path: 'app-users',
    loadChildren: () => import('@features/app-users/app-users.routes').then((m) => m.appUsersRoutes),
  },
  {
    path: 'publish-statuses',
    loadChildren: () =>
      import('@features/publish-statuses/publish-statuses.routes').then((m) => m.publishStatusesRoutes),
  },
  {
    path: 'partners',
    loadChildren: () => import('@features/partners/partners.routes').then((m) => m.partnersRoutes),
  },
  {
    path: 'course-groups',
    loadChildren: () =>
      import('@features/course-groups/course-groups.routes').then((m) => m.courseGroupsRoutes),
  },
  {
    path: 'courses',
    loadChildren: () => import('@features/courses/courses.routes').then((m) => m.coursesRoutes),
  },
  {
    path: 'featured-promo-items',
    loadChildren: () =>
      import('@features/featured-promo-items/featured-promo-items.routes').then((m) => m.featuredPromoItemsRoutes),
  },
  { path: '**', redirectTo: '' },
];
