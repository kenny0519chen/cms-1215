import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { signIn } from '@core/auth/auth.testing.spec';
import { isStrongPassword } from '@core/utils/password-policy';
import { environment } from '@env/environment';
import { ConfirmationService, MessageService } from 'primeng/api';
import { Profile } from './profile';

describe('isStrongPassword', () => {
  it('rejects fewer than 8 characters even with all four classes', () => {
    expect(isStrongPassword('Ab1!xyz')).toBeFalse();
  });

  it('rejects fewer than 3 classes', () => {
    for (const weak of ['abcdefgh', 'ABCDEFGH', '12345678', 'abcdEFGH', 'abcd1234', 'ABCD!@#$']) {
      expect(isStrongPassword(weak)).withContext(weak).toBeFalse();
    }
  });

  it('accepts any 3 or 4 classes with 8+ characters', () => {
    for (const good of ['abcdEF12', 'abcdEF!!', 'abcd12!!', 'ABCD12!!', 'Ab1!Ab1!']) {
      expect(isStrongPassword(good)).withContext(good).toBeTrue();
    }
  });
});

describe('Profile change password', () => {
  const url = `${environment.apiUrl}/Auth/change-password`;

  beforeEach(() => sessionStorage.clear());
  afterEach(() => sessionStorage.clear());

  function setup() {
    signIn(['Admin']);
    TestBed.configureTestingModule({
      imports: [Profile],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), provideNoopAnimations(), MessageService, ConfirmationService],
    });
    const fixture = TestBed.createComponent(Profile);
    fixture.autoDetectChanges();
    return { fixture, component: fixture.componentInstance, http: TestBed.inject(HttpTestingController) };
  }

  function fill(component: Profile, currentPassword: string, newPassword: string, confirmPassword: string) {
    component.passwordForm.setValue({ currentPassword, newPassword, confirmPassword });
  }

  it('does not call the API when required fields are empty', () => {
    const { component, http, fixture } = setup();

    component.changePassword();
    fixture.detectChanges();

    http.expectNone(url);
    expect(fixture.nativeElement.textContent).toContain('請輸入目前密碼');
  });

  it('does not call the API for a weak new password and shows the bilingual message', () => {
    const { component, http, fixture } = setup();

    for (const weak of ['Ab1!xyz', 'abcdefgh', 'abcd1234']) {
      fill(component, 'abc', weak, weak);
      component.changePassword();
    }
    fixture.detectChanges();

    http.expectNone(url);
    const text: string = fixture.nativeElement.textContent;
    expect(text).toContain('密碼長度至少需 8 碼，且內容須至少包含四種字元的其中三種：大寫英文／小寫英文／數字／符號');
    expect(text).toContain('Password must be at least 8 characters');
  });

  it('does not call the API when new and confirm differ', () => {
    const { component, http, fixture } = setup();

    fill(component, 'abc', 'NewPass1!', 'NewPass1?');
    component.changePassword();
    fixture.detectChanges();

    http.expectNone(url);
    expect(fixture.nativeElement.textContent).toContain('不一致');
  });

  it('sends only the three plain-text passwords, never a hash or UserId, and clears the form on success', () => {
    const { component, http } = setup();

    fill(component, 'abc', 'NewPass1!', 'NewPass1!');
    component.changePassword();

    const request = http.expectOne(url);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ currentPassword: 'abc', newPassword: 'NewPass1!', confirmPassword: 'NewPass1!' });
    request.flush(null, { status: 204, statusText: 'No Content' });

    expect(component.passwordForm.getRawValue()).toEqual({ currentPassword: '', newPassword: '', confirmPassword: '' });
    expect(component.changing()).toBeFalse();
  });

  it('keeps the form and stops loading when the API rejects the current password', () => {
    const { component, http } = setup();

    fill(component, 'wrong', 'NewPass1!', 'NewPass1!');
    component.changePassword();
    http.expectOne(url).flush({ detail: '目前密碼不正確。' }, { status: 400, statusText: 'Bad Request' });

    expect(component.changing()).toBeFalse();
    expect(component.passwordForm.controls.newPassword.value).toBe('NewPass1!');
  });
});
