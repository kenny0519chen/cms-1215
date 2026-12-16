import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { environment } from '@env/environment';
import { catchError, throwError } from 'rxjs';
import { AuthService } from './auth.service';

/** Adds the Bearer token to API requests, and signs out when the API answers 401. */
export const authInterceptor: HttpInterceptorFn = (request, next) => {
  // Other hosts must never receive the token.
  if (!request.url.startsWith(environment.apiUrl)) return next(request);

  const auth = inject(AuthService);
  const token = auth.token;
  const outgoing = token ? request.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : request;

  return next(outgoing).pipe(
    catchError((error: unknown) => {
      // A 401 from the login call is a wrong password, which the Login page reports itself.
      const isLogin = request.url.toLowerCase().endsWith('/auth/login');
      if (error instanceof HttpErrorResponse && error.status === 401 && !isLogin) auth.logout();
      return throwError(() => error);
    }),
  );
};
