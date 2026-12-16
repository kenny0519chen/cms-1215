import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';
import { signIn } from '@core/auth/auth.testing.spec';
import { ConfirmationService, MessageService } from 'primeng/api';
import { App } from './app';

describe('App', () => {
  beforeEach(() => sessionStorage.clear());
  afterEach(() => sessionStorage.clear());

  function render(roles: string[] = ['Admin']): HTMLElement {
    signIn(roles);
    TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        MessageService,
        ConfirmationService,
      ],
    });
    const fixture = TestBed.createComponent(App);
    fixture.autoDetectChanges();
    return fixture.nativeElement;
  }

  it('shows the AppRole link under the Admin group', () => {
    const element = render();

    expect(element.querySelector('.nav-group')?.textContent).toContain('系統管理 Admin');
    const link = element.querySelector('a.nav-item');
    expect(link?.textContent).toContain('角色 AppRole');
    expect(link?.getAttribute('href')).toBe('/app-roles');
  });

  it('shows the AppUser link under the Admin group', () => {
    const link = render().querySelector('a.nav-item[href="/app-users"]');

    expect(link?.textContent).toContain('使用者 AppUser');
  });

  it('shows the PublishStatus link', () => {
    const link = render().querySelector('a.nav-item[href="/publish-statuses"]');

    expect(link?.textContent).toContain('發布狀態 PublishStatus');
  });

  it('shows the Partner link under the Course group', () => {
    const element = render();

    expect(element.querySelectorAll('.nav-group')[1].textContent).toContain('課程管理 Course');
    const link = element.querySelector('a.nav-item[href="/partners"]');
    expect(link?.textContent).toContain('合作廠商 Partner');
  });

  it('shows the CourseGroup link under the Course group', () => {
    const link = render().querySelector('a.nav-item[href="/course-groups"]');

    expect(link?.textContent).toContain('課程群組 Course Group');
  });

  it('shows the Course link under the Course group', () => {
    const link = render().querySelector('a.nav-item[href="/courses"]');

    expect(link?.textContent).toContain('課程 Course');
  });

  it('shows the FeaturedPromoItem link under the Home group', () => {
    const element = render();

    expect(element.querySelectorAll('.nav-group')[2].textContent).toContain('首頁 Home');
    const link = element.querySelector('a.nav-item[href="/featured-promo-items"]');
    expect(link?.textContent).toContain('上稿作業 FeaturedPromoItem');
  });

  it('collapses and expands a group', async () => {
    const element = render();
    const group = element.querySelector<HTMLButtonElement>('.nav-group')!;

    group.click();
    TestBed.tick();
    expect(element.querySelector('a.nav-item[href="/app-roles"]')).toBeNull();
    expect(element.querySelector('a.nav-item[href="/partners"]')).not.toBeNull();

    group.click();
    TestBed.tick();
    expect(element.querySelector('a.nav-item[href="/app-roles"]')).not.toBeNull();
  });

  describe('Admin menu', () => {
    const adminGroup = (element: HTMLElement) =>
      Array.from(element.querySelectorAll('.nav-group')).find((g) => g.textContent?.includes('系統管理 Admin'));

    it('is shown when the roles include Admin', () => {
      expect(adminGroup(render(['Editor', 'Admin']))).toBeDefined();
    });

    it('is shown when Admin is the only role (single string claim)', () => {
      expect(adminGroup(render('Admin' as unknown as string[]))).toBeDefined();
    });

    it('is hidden when the roles do not include Admin', () => {
      const element = render(['Editor']);

      expect(adminGroup(element)).toBeUndefined();
      expect(element.querySelector('a.nav-item[href="/app-roles"]')).toBeNull();
      expect(element.querySelector('a.nav-item[href="/partners"]')).not.toBeNull();
    });

    it('is hidden when the user has no roles', () => {
      expect(adminGroup(render([]))).toBeUndefined();
    });
  });

  describe('header', () => {
    it('shows the signed-in UserName', () => {
      expect(render().querySelector('.topbar')?.textContent).toContain('海倫');
    });

    it('has a My Profile link', () => {
      const link = render().querySelector('.topbar a.profile-link');

      expect(link?.textContent).toContain('My Profile');
      expect(link?.getAttribute('href')).toBe('/profile');
    });

    it('logs out: clears session storage and goes to Login', () => {
      const element = render();
      const navigate = spyOn(TestBed.inject(Router), 'navigateByUrl').and.resolveTo(true);

      element.querySelector<HTMLButtonElement>('.logout')!.click();
      TestBed.tick();

      expect(sessionStorage.length).toBe(0);
      expect(navigate).toHaveBeenCalledWith('/login');
      expect(element.querySelector('.sidebar')).toBeNull();
      expect(element.querySelector('.topbar')).toBeNull();
    });
  });
});
