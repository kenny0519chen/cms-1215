import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { environment } from '@env/environment';
import { authInterceptor } from './auth.interceptor';
import { signIn } from './auth.testing.spec';

describe('authInterceptor', () => {
  const url = `${environment.apiUrl}/courses`;
  let http: HttpClient;
  let controller: HttpTestingController;
  let router: Router;

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
      ],
    });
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

  it('does not sign out when the login call itself answers 401 (wrong password)', () => {
    signIn();
    const navigate = spyOn(router, 'navigateByUrl');

    http.post(`${environment.apiUrl}/Auth/login`, {}).subscribe({ error: () => undefined });
    controller.expectOne(`${environment.apiUrl}/Auth/login`).flush({}, { status: 401, statusText: 'Unauthorized' });

    expect(navigate).not.toHaveBeenCalled();
  });
});
