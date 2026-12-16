import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';
import { authInterceptor } from '@core/auth/auth.interceptor';
import { signIn } from '@core/auth/auth.testing.spec';
import { MenuGroup } from '@core/menu/menu.model';
import { environment } from '@env/environment';
import { ConfirmationService, MessageService } from 'primeng/api';
import { App } from './app';

const MENU_URL = `${environment.apiUrl}/menu`;

/** What the API answers with: two groups, in an order no hard-coded menu would have. */
const MENU: MenuGroup[] = [
  {
    pkid: 2,
    labelZh: '課程管理',
    labelEn: 'Course',
    icon: 'pi pi-book',
    items: [
      { pkid: 5, menuGroupId: 1, labelZh: '課程', labelEn: 'Course', route: '/courses', icon: 'pi pi-graduation-cap', isPublic: false },
      { pkid: 4, menuGroupId: 1, labelZh: '合作廠商', labelEn: 'Partner', route: '/partners', icon: 'pi pi-building', isPublic: false },
    ],
  },
  {
    pkid: 1,
    labelZh: '系統管理',
    labelEn: 'Admin',
    icon: 'pi pi-shield',
    items: [{ pkid: 1, menuGroupId: 1, labelZh: '角色', labelEn: 'AppRole', route: '/app-roles', icon: 'pi pi-id-card', isPublic: false }],
  },
];

describe('App', () => {
  beforeEach(() => sessionStorage.clear());
  afterEach(() => sessionStorage.clear());

  function create() {
    TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        MessageService,
        ConfirmationService,
      ],
    });
    const fixture = TestBed.createComponent(App);
    fixture.autoDetectChanges();
    return { element: fixture.nativeElement as HTMLElement, http: TestBed.inject(HttpTestingController) };
  }

  /** A signed-in app whose menu request has been answered. */
  function render(menu: MenuGroup[] = MENU, roles = ['Admin']): HTMLElement {
    signIn(roles);
    const { element, http } = create();
    http.expectOne(MENU_URL).flush(menu);
    TestBed.tick();
    return element;
  }

  const groupLabels = (element: HTMLElement) =>
    Array.from(element.querySelectorAll('.nav-group'), (g) => g.textContent?.trim());
  const routes = (element: HTMLElement) =>
    Array.from(element.querySelectorAll('a.nav-item'), (a) => a.getAttribute('href'));

  describe('sidebar', () => {
    it('shows the groups and items of the menu response, in its order', () => {
      const element = render();

      expect(groupLabels(element)).toEqual(['課程管理 Course', '系統管理 Admin']);
      expect(routes(element)).toEqual(['/courses', '/partners', '/app-roles']);
    });

    // The server may still send one: a granted item can later be re-routed to such a page.
    it('hides Admin-only pages, and groups left without any item, from users who are not Admin', () => {
      const [course, admin] = MENU;
      const mixed = { ...course, items: [...course.items, ...admin.items] };

      const element = render([mixed, admin], ['Editor']);

      expect(groupLabels(element)).toEqual(['課程管理 Course']);
      expect(routes(element)).toEqual(['/courses', '/partners']);
    });

    it('shows each item with its icon and "中文 English" label', () => {
      const link = render().querySelector('a.nav-item[href="/partners"]')!;

      expect(link.textContent?.trim()).toBe('合作廠商 Partner');
      expect(link.querySelector('i')?.className).toBe('pi pi-building');
    });

    it('collapses and expands a group', () => {
      const element = render();
      const group = element.querySelector<HTMLButtonElement>('.nav-group')!;

      group.click();
      TestBed.tick();
      expect(routes(element)).toEqual(['/app-roles']);

      group.click();
      TestBed.tick();
      expect(routes(element)).toEqual(['/courses', '/partners', '/app-roles']);
    });

    it('expands the sidebar and the clicked group when a collapsed sidebar group is clicked', () => {
      const element = render();
      const group = element.querySelector<HTMLButtonElement>('.nav-group')!;
      group.click();
      element.querySelector<HTMLButtonElement>('.brand button')!.click();
      TestBed.tick();
      expect(routes(element)).toEqual([]);

      group.click();
      TestBed.tick();

      expect(routes(element)).toEqual(['/courses', '/partners', '/app-roles']);
    });

    for (const [status, summary] of [
      [500, '伺服器錯誤'],
      [0, '無法載入選單'],
    ] as const) {
      it(`stays empty and reports the error when the menu cannot be loaded (status ${status})`, () => {
        signIn(['Admin']);
        const { element, http } = create();
        const toast = spyOn(TestBed.inject(MessageService), 'add');

        const request = http.expectOne(MENU_URL);
        if (status === 0) request.error(new ProgressEvent('error'));
        else request.flush(null, { status, statusText: 'Server Error' });
        TestBed.tick();

        expect(element.querySelector('.sidebar')).not.toBeNull();
        expect(groupLabels(element)).toEqual([]);
        expect(toast.calls.allArgs().map(([message]) => message.summary)).toEqual([summary]);
      });
    }

    it('does not ask for a menu before anyone has signed in', () => {
      const { element, http } = create();

      http.expectNone(MENU_URL);
      expect(element.querySelector('.sidebar')).toBeNull();
    });
  });

  describe('header', () => {
    it('shows the signed-in UserName', () => {
      expect(render().querySelector('.topbar')?.textContent).toContain('海倫');
    });

    it('has a My Profile link, whatever the menu holds', () => {
      const link = render([]).querySelector('.topbar a.profile-link');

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
