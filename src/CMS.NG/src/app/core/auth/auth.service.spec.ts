import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { environment } from '@env/environment';
import { AuthService, PROFILE_KEY, rolesFromToken } from './auth.service';
import { fakeToken, signIn } from './auth.testing.spec';

describe('AuthService', () => {
  beforeEach(() => sessionStorage.clear());
  afterEach(() => sessionStorage.clear());

  function create() {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    return { service: TestBed.inject(AuthService), http: TestBed.inject(HttpTestingController) };
  }

  it('posts the credentials and stores the profile in session storage only', () => {
    const { service, http } = create();
    const profile = { userId: 'helen', userName: '海倫', accessToken: fakeToken(['Admin']) };

    service.login({ userId: 'helen', password: 'abc' }).subscribe();
    const request = http.expectOne(`${environment.apiUrl}/Auth/login`);
    expect(request.request.body).toEqual({ userId: 'helen', password: 'abc' });
    request.flush(profile);

    expect(JSON.parse(sessionStorage.getItem(PROFILE_KEY)!)).toEqual(profile);
    expect(localStorage.getItem(PROFILE_KEY)).toBeNull();
    expect(service.userName()).toBe('海倫');
    expect(service.isAdmin()).toBeTrue();
  });

  it('reads the signed-in user from session storage on start', () => {
    signIn(['Editor'], '米爾斯');
    const { service } = create();

    expect(service.userName()).toBe('米爾斯');
    expect(service.roles()).toEqual(['Editor']);
    expect(service.isAdmin()).toBeFalse();
  });

  it('logout clears session storage and returns to Login', () => {
    signIn(['Admin']);
    const { service } = create();
    const navigate = spyOn(TestBed.inject(Router), 'navigateByUrl').and.resolveTo(true);

    service.logout();

    expect(sessionStorage.length).toBe(0);
    expect(service.profile()).toBeNull();
    expect(navigate).toHaveBeenCalledWith('/login');
  });

  describe('rolesFromToken', () => {
    it('reads one role (a string claim) and several (an array claim)', () => {
      expect(rolesFromToken(fakeToken('Admin'))).toEqual(['Admin']);
      expect(rolesFromToken(fakeToken(['Admin', 'Editor']))).toEqual(['Admin', 'Editor']);
    });

    it('returns no roles for a missing or malformed token', () => {
      expect(rolesFromToken(undefined)).toEqual([]);
      expect(rolesFromToken('garbage')).toEqual([]);
      expect(rolesFromToken('a.%%%.c')).toEqual([]);
    });
  });
});
