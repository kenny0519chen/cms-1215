import { Routes } from '@angular/router';
import { adminGuard, authGuard } from '@core/auth/auth.guard';

export const routes: Routes = [
  // The Login page is the only public route.
  {
    path: 'login',
    title: '登入',
    loadComponent: () => import('@features/login/login').then((m) => m.Login),
  },
  {
    path: '',
    canActivateChild: [authGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'courses' },
      {
        path: 'profile',
        title: '我的資料',
        loadComponent: () => import('@features/profile/profile').then((m) => m.Profile),
      },
      {
        path: 'app-roles',
        canActivate: [adminGuard],
        loadChildren: () => import('@features/app-roles/app-roles.routes').then((m) => m.appRolesRoutes),
      },
      {
        path: 'app-users',
        canActivate: [adminGuard],
        loadChildren: () => import('@features/app-users/app-users.routes').then((m) => m.appUsersRoutes),
      },
      {
        path: 'publish-statuses',
        canActivate: [adminGuard],
        loadChildren: () =>
          import('@features/publish-statuses/publish-statuses.routes').then((m) => m.publishStatusesRoutes),
      },
      {
        path: 'menus',
        canActivate: [adminGuard],
        loadChildren: () => import('@features/menus/menus.routes').then((m) => m.menusRoutes),
      },
      {
        path: 'menu-permissions',
        canActivate: [adminGuard],
        loadChildren: () =>
          import('@features/menus/menu-permissions.routes').then((m) => m.menuPermissionsRoutes),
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
      {
        path: 'token-usage',
        loadChildren: () => import('@features/token-usage/token-usage.routes').then((m) => m.tokenUsageRoutes),
      },
      { path: '**', redirectTo: '' },
    ],
  },
];
