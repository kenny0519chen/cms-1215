import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { AuthService, PROFILE_KEY } from '@core/auth/auth.service';
import { signIn } from '@core/auth/auth.testing.spec';
import { environment } from '@env/environment';
import { ConfirmationService, MessageService } from 'primeng/api';
import { App } from '../../app';
import { Profile } from './profile';

describe('Profile', () => {
  const url = `${environment.apiUrl}/Auth/profile`;

  beforeEach(() => sessionStorage.clear());
  afterEach(() => sessionStorage.clear());

  function setup(roles: string[] = ['Admin', 'Editor']) {
    const token = signIn(roles);
    TestBed.configureTestingModule({
      imports: [Profile],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        MessageService,
        ConfirmationService,
      ],
    });
    const fixture = TestBed.createComponent(Profile);
    fixture.autoDetectChanges();
    const element: HTMLElement = fixture.nativeElement;
    return {
      token,
      fixture,
      element,
      component: fixture.componentInstance,
      http: TestBed.inject(HttpTestingController),
      input: (id: string) => element.querySelector<HTMLInputElement>(`#${id}`)!,
    };
  }

  it('shows UserId read-only and UserName editable', () => {
    const { input } = setup();

    expect(input('userId').value).toBe('helen');
    expect(input('userId').readOnly).toBeTrue();
    expect(input('userName').value).toBe('海倫');
    expect(input('userName').readOnly).toBeFalse();
    expect(input('userName').disabled).toBeFalse();
  });

  it('lists the roles as text, with no input to change them', () => {
    const { element } = setup();

    const roles = Array.from(element.querySelectorAll('.roles li')).map((li) => li.textContent?.trim());
    expect(roles).toEqual(['Admin', 'Editor']);
    expect(element.querySelectorAll('form')[0].querySelectorAll('input').length).toBe(2); // UserId and UserName only
  });

  it('shows a placeholder when the user has no roles', () => {
    expect(setup([]).element.querySelector('.roles')?.textContent).toContain('無');
  });

  it('sends only the UserName, trimmed, and never UserId or roles', () => {
    const { component, http } = setup();

    component.form.setValue({ userName: '  新海倫  ' });
    component.save();

    const request = http.expectOne(url);
    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toEqual({ userName: '新海倫' });
    request.flush({ userId: 'helen', userName: '新海倫' });
  });

  it('updates the shell and session storage on success, keeping the token and UserId', () => {
    const { token, component, http } = setup();
    const auth = TestBed.inject(AuthService);

    component.form.setValue({ userName: '新海倫' });
    component.save();
    http.expectOne(url).flush({ userId: 'helen', userName: '新海倫' });

    expect(auth.userName()).toBe('新海倫');
    expect(JSON.parse(sessionStorage.getItem(PROFILE_KEY)!)).toEqual({
      userId: 'helen',
      userName: '新海倫',
      accessToken: token,
    });
    expect(auth.roles()).toEqual(['Admin', 'Editor']);
  });

  it('shows the new name in the app shell topbar after saving', () => {
    signIn(['Admin']);
    TestBed.configureTestingModule({
      imports: [App, Profile],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        MessageService,
        ConfirmationService,
      ],
    });
    const shell = TestBed.createComponent(App);
    shell.autoDetectChanges();
    const page = TestBed.createComponent(Profile);
    page.autoDetectChanges();
    expect(shell.nativeElement.querySelector('.topbar .user').textContent).toContain('海倫');

    page.componentInstance.form.setValue({ userName: '新海倫' });
    page.componentInstance.save();
    TestBed.inject(HttpTestingController).expectOne(url).flush({ userId: 'helen', userName: '新海倫' });
    shell.detectChanges();

    expect(shell.nativeElement.querySelector('.topbar .user').textContent).toContain('新海倫');
  });

  it('does not call the API for an empty or whitespace-only name', () => {
    const { component, http, fixture } = setup();

    for (const userName of ['', '   ']) {
      component.form.setValue({ userName });
      component.save();
    }
    fixture.detectChanges();

    http.expectNone(url);
    expect(fixture.nativeElement.textContent).toContain('必填');
  });

  it('keeps the old name everywhere when the save fails', () => {
    const { component, http } = setup();
    const auth = TestBed.inject(AuthService);

    component.form.setValue({ userName: '新海倫' });
    component.save();
    http.expectOne(url).flush({ detail: '找不到此使用者，請重新登入。' }, { status: 404, statusText: 'Not Found' });

    expect(auth.userName()).toBe('海倫');
    expect(JSON.parse(sessionStorage.getItem(PROFILE_KEY)!).userName).toBe('海倫');
    expect(component.saving()).toBeFalse();
  });
});
