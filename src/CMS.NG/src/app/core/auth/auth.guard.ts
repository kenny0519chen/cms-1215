import { inject } from '@angular/core';
import { CanActivateChildFn, CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';

/** Blocks app routes without a token in session storage and redirects to the Login page. */
export const authGuard: CanActivateChildFn = () => {
  const router = inject(Router);
  return inject(AuthService).token ? true : router.createUrlTree(['/login']);
};

/** Admin pages: signed-in users without the Admin role are sent to the home page. */
export const adminGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  return auth.isAdmin() ? true : inject(Router).createUrlTree(['/']);
};
