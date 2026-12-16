import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { environment } from '@env/environment';
import { MessageService } from 'primeng/api';
import { authInterceptor } from './auth.interceptor';
import { signIn } from './auth.testing.spec';

describe('authInterceptor', () => {
  const url = `${environment.apiUrl}/courses`;
  let http: HttpClient;
  let controller: HttpTestingController;
  let router: Router;
  let messages: MessageService;

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        MessageService,
      ],
    });
    messages = TestBed.inject(MessageService);
    http = TestBed.inject(HttpClient);
    controller = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
  });

  afterEach(() => {
    controller.verify();
    sessionStorage.clear();
  });

  it('attaches the stored token as a Bearer header', () => {
    const token = signIn();

    http.get(url).subscribe();

    expect(controller.expectOne(url).request.headers.get('Authorization')).toBe(`Bearer ${token}`);
  });

  it('sends no Authorization header without a token', () => {
    http.get(url).subscribe();

    expect(controller.expectOne(url).request.headers.has('Authorization')).toBeFalse();
  });

  it('does not send the token to other hosts', () => {
    signIn();

    http.get('https://example.com/data').subscribe();

    expect(controller.expectOne('https://example.com/data').request.headers.has('Authorization')).toBeFalse();
  });

  it('clears session storage and redirects to Login on a 401', () => {
    signIn();
    sessionStorage.setItem('list-state', '{}');
    const navigate = spyOn(router, 'navigateByUrl').and.resolveTo(true);
    let failed = false;

    http.get(url).subscribe({ error: () => (failed = true) });
    controller.expectOne(url).flush({}, { status: 401, statusText: 'Unauthorized' });

    expect(failed).toBeTrue();
    expect(sessionStorage.length).toBe(0);
    expect(navigate).toHaveBeenCalledWith('/login');
  });

  it('leaves the session alone on other errors', () => {
    signIn();
    const navigate = spyOn(router, 'navigateByUrl');

    http.get(url).subscribe({ error: () => undefined });
    controller.expectOne(url).flush({}, { status: 500, statusText: 'Server Error' });

    expect(sessionStorage.length).toBe(1);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('toasts the safe message from the body on a 500 and rethrows the error', () => {
    signIn();
    const add = spyOn(messages, 'add');
    const navigate = spyOn(router, 'navigateByUrl');
    let status = 0;

    http.get(url).subscribe({ error: (e) => (status = e.status) });
    controller
      .expectOne(url)
      .flush({ status: 500, detail: '發生未預期的錯誤，請稍後再試。' }, { status: 500, statusText: 'Server Error' });

    expect(status).toBe(500);
    expect(add).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({ severity: 'error', detail: '發生未預期的錯誤，請稍後再試。' }),
    );
    expect(navigate).not.toHaveBeenCalled();
  });

  it('toasts a fallback message when a 5xx has no detail in the body', () => {
    const add = spyOn(messages, 'add');

    http.get(url).subscribe({ error: () => undefined });
    controller.expectOne(url).flush('<html>Bad Gateway</html>', { status: 502, statusText: 'Bad Gateway' });

    expect(add).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({ severity: 'error', detail: '發生未預期的錯誤，請稍後再試。' }),
    );
  });

  it('shows no error toast for a 401 (it redirects instead) or a 400 (the form shows it)', () => {
    signIn();
    spyOn(router, 'navigateByUrl').and.resolveTo(true);
    const add = spyOn(messages, 'add');

    http.get(url).subscribe({ error: () => undefined });
    controller.expectOne(url).flush({}, { status: 401, statusText: 'Unauthorized' });
    http.get(url).subscribe({ error: () => undefined });
    controller.expectOne(url).flush({ detail: 'x' }, { status: 400, statusText: 'Bad Request' });

    expect(add).not.toHaveBeenCalled();
  });

  it('does not toast for 5xx from other hosts', () => {
    const add = spyOn(messages, 'add');

    http.get('https://example.com/data').subscribe({ error: () => undefined });
    controller.expectOne('https://example.com/data').flush({}, { status: 500, statusText: 'Server Error' });

    expect(add).not.toHaveBeenCalled();
  });

  it('does not sign out when the login call itself answers 401 (wrong password)', () => {
    signIn();
    const navigate = spyOn(router, 'navigateByUrl');

    http.post(`${environment.apiUrl}/Auth/login`, {}).subscribe({ error: () => undefined });
    controller.expectOne(`${environment.apiUrl}/Auth/login`).flush({}, { status: 401, statusText: 'Unauthorized' });

    expect(navigate).not.toHaveBeenCalled();
  });
});
