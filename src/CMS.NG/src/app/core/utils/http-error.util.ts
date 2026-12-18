import { HttpErrorResponse } from '@angular/common/http';
import { MessageService } from 'primeng/api';

/** Turns a failed API call into a message that can be shown to the user. */
export function httpErrorMessage(error: unknown): string {
  if (error instanceof HttpErrorResponse) {
    if (typeof error.error?.detail === 'string') return error.error.detail;
    if (error.status === 0) return '無法連線到伺服器。';
    if (error.status === 404) return '找不到資料，可能已被刪除。';
    if (error.status === 400) return '輸入的資料不正確。';
  }
  return '發生未預期的錯誤，請稍後再試。';
}

/**
 * True for answers the auth interceptor already handles, so callers must not toast them again: 5xx, which it toasts,
 * and 401, which signs the user out to Login (a 401 from the login call is a wrong password, left to the Login page).
 */
export function isShownGlobally(error: unknown): boolean {
  if (!(error instanceof HttpErrorResponse)) return false;
  if (error.status === 401) return !error.url?.toLowerCase().endsWith('/auth/login');
  return error.status >= 500;
}

/** Toasts a failed API call, except those the auth interceptor already handled (see isShownGlobally). */
export function showHttpError(messages: MessageService, summary: string, error: unknown): void {
  if (isShownGlobally(error)) return;
  messages.add({ severity: 'error', summary, detail: httpErrorMessage(error) });
}
