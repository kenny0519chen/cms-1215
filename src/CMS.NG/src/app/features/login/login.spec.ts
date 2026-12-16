import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter, Router } from '@angular/router';
import { PROFILE_KEY } from '@core/auth/auth.service';
import { fakeToken } from '@core/auth/auth.testing.spec';
import { environment } from '@env/environment';
import { Login } from './login';

describe('Login', () => {
  const url = `${environment.apiUrl}/Auth/login`;

  beforeEach(() => sessionStorage.clear());
  afterEach(() => sessionStorage.clear());

  function setup() {
    TestBed.configureTestingModule({
      imports: [Login],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), provideNoopAnimations()],
    });
    const fixture = TestBed.createComponent(Login);
    fixture.autoDetectChanges();
    return {
      fixture,
      component: fixture.componentInstance,
      http: TestBed.inject(HttpTestingController),
      navigate: spyOn(TestBed.inject(Router), 'navigateByUrl').and.resolveTo(true),
    };
  }

  it('does not call the API while the form is empty', () => {
    const { component, http } = setup();

    component.submit();

    http.expectNone(url);
  });

  it('stores the profile in session storage and leaves the page on success', () => {
    const { component, http, navigate } = setup();
    const profile = { userId: 'helen', userName: '海倫', accessToken: fakeToken(['Admin']) };

    component.form.setValue({ userId: 'helen', password: 'abc' });
    component.submit();
    http.expectOne(url).flush(profile);

    expect(JSON.parse(sessionStorage.getItem(PROFILE_KEY)!)).toEqual(profile);
    expect(navigate).toHaveBeenCalledWith('/');
  });

  it('shows the server message and stores nothing on a wrong password', () => {
    const { fixture, component, http, navigate } = setup();

    component.form.setValue({ userId: 'helen', password: 'wrong' });
    component.submit();
    http.expectOne(url).flush({ detail: '帳號或密碼錯誤。' }, { status: 401, statusText: 'Unauthorized' });
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('帳號或密碼錯誤。');
    expect(sessionStorage.getItem(PROFILE_KEY)).toBeNull();
    expect(navigate).not.toHaveBeenCalled();
  });
});
