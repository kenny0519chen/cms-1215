import { HttpErrorResponse } from '@angular/common/http';
import { MessageService } from 'primeng/api';
import { showHttpError } from './http-error.util';

describe('showHttpError', () => {
  const messages = jasmine.createSpyObj<MessageService>('MessageService', ['add']);
  beforeEach(() => messages.add.calls.reset());

  it('toasts the API detail for a 4xx', () => {
    showHttpError(messages, '儲存失敗', new HttpErrorResponse({ status: 409, error: { detail: '代碼重複' } }));

    expect(messages.add).toHaveBeenCalledOnceWith({ severity: 'error', summary: '儲存失敗', detail: '代碼重複' });
  });

  it('toasts when the server is unreachable (status 0)', () => {
    showHttpError(messages, '儲存失敗', new HttpErrorResponse({ status: 0 }));

    expect(messages.add).toHaveBeenCalledTimes(1);
  });

  for (const status of [500, 502, 503]) {
    it(`does not toast a ${status}, which the auth interceptor already toasted`, () => {
      showHttpError(messages, '儲存失敗', new HttpErrorResponse({ status, error: { detail: 'x' } }));

      expect(messages.add).not.toHaveBeenCalled();
    });
  }

  it('does not toast a 401, which signs the user out to Login', () => {
    showHttpError(messages, '無法載入選單', new HttpErrorResponse({ status: 401, url: 'http://localhost:5000/api/menu' }));

    expect(messages.add).not.toHaveBeenCalled();
  });

  it('still toasts a 401 from the login call, which the interceptor leaves to the Login page', () => {
    showHttpError(messages, '登入失敗', new HttpErrorResponse({ status: 401, url: 'http://localhost:5000/api/auth/login' }));

    expect(messages.add).toHaveBeenCalledTimes(1);
  });
});
