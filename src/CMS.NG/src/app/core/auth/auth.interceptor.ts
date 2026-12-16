import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { environment } from '@env/environment';
import { httpErrorMessage } from '@core/utils/http-error.util';
import { MessageService } from 'primeng/api';
import { catchError, throwError } from 'rxjs';
import { AuthService } from './auth.service';

/**
 * Adds the Bearer token to API requests, signs out when the API answers 401,
 * and toasts the API's safe message when it answers 5xx.
 */
export const authInterceptor: HttpInterceptorFn = (request, next) => {
  // Other hosts must never receive the token.
  if (!request.url.startsWith(environment.apiUrl)) return next(request);

  const auth = inject(AuthService);
  const messages = inject(MessageService);
  const token = auth.token;
  const outgoing = token ? request.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : request;

  return next(outgoing).pipe(
    catchError((error: unknown) => {
      // A 401 from the login call is a wrong password, which the Login page reports itself.
      const isLogin = request.url.toLowerCase().endsWith('/auth/login');
      if (error instanceof HttpErrorResponse && error.status === 401 && !isLogin) auth.logout();
      if (error instanceof HttpErrorResponse && error.status >= 500) {
        messages.add({ severity: 'error', summary: '伺服器錯誤', detail: httpErrorMessage(error) });
      }
      return throwError(() => error);
    }),
  );
};
