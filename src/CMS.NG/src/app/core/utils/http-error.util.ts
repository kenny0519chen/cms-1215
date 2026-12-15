import { HttpErrorResponse } from '@angular/common/http';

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
