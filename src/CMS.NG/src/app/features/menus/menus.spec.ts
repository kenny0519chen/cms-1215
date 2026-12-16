import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { authInterceptor } from '@core/auth/auth.interceptor';
import { signIn } from '@core/auth/auth.testing.spec';
import { MenuGroup } from '@core/menu/menu.model';
import { environment } from '@env/environment';
import { ConfirmationService, MessageService } from 'primeng/api';
import { App } from '../../app';
import { routes } from '../../app.routes';

const MENU_URL = `${environment.apiUrl}/menu`;
const GROUPS_URL = `${environment.apiUrl}/menu-groups`;

const ADMIN: MenuGroup = {
  pkid: 1,
  labelZh: '系統管理',
  labelEn: 'Admin',
  icon: 'pi pi-shield',
  items: [{ pkid: 8, labelZh: '選單管理', labelEn: 'Menu', route: '/menus', icon: 'pi pi-bars' }],
};
const EMPTY: MenuGroup = { pkid: 4, labelZh: '報表', labelEn: 'Reports', icon: 'pi pi-chart-bar', items: [] };

describe('Menu editor', () => {
  let fixture: ComponentFixture<App>;
  let http: HttpTestingController;
  let router: Router;

  beforeEach(() => sessionStorage.clear());
  afterEach(() => sessionStorage.clear());

  /** The whole app, signed in and on the given page, with the sidebar's menu answered. */
  async function open(url: string, roles = ['Admin']): Promise<void> {
    signIn(roles);
    TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter(routes, withComponentInputBinding()),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        MessageService,
        ConfirmationService,
      ],
    });
    fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    http.expectOne(MENU_URL).flush([ADMIN]);
    await router.navigateByUrl(url);
    fixture.detectChanges();
  }

  const element = () => fixture.nativeElement as HTMLElement;
  const find = <T extends HTMLElement = HTMLElement>(selector: string) => element().querySelector<T>(selector)!;
  const texts = (selector: string, root: ParentNode = element()) =>
    Array.from(root.querySelectorAll(selector), (e) => e.textContent?.trim());

  function answer(method: string, url: string, body: unknown = null, status = 200): void {
    const request = http.expectOne({ method, url });
    request.flush(body as object, { status, statusText: status < 400 ? 'OK' : 'Error' });
    fixture.detectChanges();
  }

  describe('tree', () => {
    it('shows every group with its items, empty groups included', async () => {
      await open('/menus');
      answer('GET', GROUPS_URL, [ADMIN, EMPTY]);

      expect(find('h1').textContent).toContain('選單管理 Menu');
      expect(texts('.group h2')).toEqual(['系統管理 Admin', '報表 Reports']);
      const [admin, empty] = Array.from(element().querySelectorAll('.group'));
      expect(texts('li', admin)).toEqual(['選單管理 Menu /menus']);
      expect(empty.textContent).toContain('尚無項目');
    });

    it('sends users who are not Admin away', async () => {
      await open('/menus', ['Editor']);

      expect(router.url).toBe('/courses');
      http.expectNone(GROUPS_URL);
    });
  });

  const AUDIT_URL = `${environment.apiUrl}/rowaudit?tableName=MenuGroup&pkid=4`;

  function type(selector: string, value: string): void {
    const input = find<HTMLInputElement>(selector);
    input.value = value;
    input.dispatchEvent(new Event('input'));
  }

  function pickIcon(name: string): void {
    find('p-select .p-select-label').click();
    fixture.detectChanges();
    document.querySelector<HTMLElement>(`.p-select-option[aria-label="${name}"]`)!.click();
    fixture.detectChanges();
  }

  async function click(selector: string): Promise<void> {
    find(selector).click();
    await fixture.whenStable(); // the lazy-loaded page
    fixture.detectChanges();
  }

  async function submit(): Promise<void> {
    find('form').dispatchEvent(new Event('submit'));
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
  }

  const sidebarGroups = () => texts('.nav-group');

  describe('adding a group', () => {
    it('is reached from the tree, saves, returns to the tree and reloads the sidebar', async () => {
      await open('/menus');
      answer('GET', GROUPS_URL, [ADMIN]);
      await click('a[href="/menus/groups/new"]');

      expect(find('h1').textContent).toContain('新增選單群組');
      expect(element().querySelector('app-row-audit-badge')).toBeNull();
      type('#labelZh', ' 報表 ');
      type('#labelEn', ' Reports ');
      pickIcon('pi pi-chart-bar');
      expect(find('.icon-preview').classList).toContain('pi-chart-bar');
      await submit();

      const request = http.expectOne({ method: 'POST', url: GROUPS_URL });
      expect(request.request.body).toEqual({ pkid: 0, labelZh: '報表', labelEn: 'Reports', icon: 'pi pi-chart-bar' });
      request.flush(EMPTY, { status: 201, statusText: 'Created' });
      await new Promise((resolve) => setTimeout(resolve));
      fixture.detectChanges();

      expect(router.url).toBe('/menus');
      answer('GET', MENU_URL, [ADMIN, { ...EMPTY, items: ADMIN.items }]);
      answer('GET', GROUPS_URL, [ADMIN, EMPTY]);
      expect(sidebarGroups()).toEqual(['系統管理 Admin', '報表 Reports']);
    });

    it('needs both labels and an icon', async () => {
      await open('/menus/groups/new');

      await submit();

      http.expectNone(GROUPS_URL);
      expect(texts('.field .error')).toEqual(['必填，最多 50 字。', '必填，最多 50 字。', '請選擇圖示。']);
    });
  });

  describe('editing a group', () => {
    it('loads the group, shows its history badge, saves and reloads the sidebar', async () => {
      await open('/menus');
      answer('GET', GROUPS_URL, [ADMIN, EMPTY]);
      await click('a[href="/menus/groups/4/edit"]');
      answer('GET', `${GROUPS_URL}/4`, EMPTY);
      answer('GET', AUDIT_URL, []);

      expect(find('h1').textContent).toContain('編輯選單群組');
      expect(element().querySelector('.actions app-row-audit-badge')).not.toBeNull();
      expect(find<HTMLInputElement>('#labelZh').value).toBe('報表');
      expect(find('.icon-preview').classList).toContain('pi-chart-bar');
      type('#labelEn', 'Stats');
      await submit();

      const request = http.expectOne({ method: 'PUT', url: GROUPS_URL });
      expect(request.request.body).toEqual({ pkid: 4, labelZh: '報表', labelEn: 'Stats', icon: 'pi pi-chart-bar' });
      request.flush(null, { status: 204, statusText: 'No Content' });
      await new Promise((resolve) => setTimeout(resolve));
      fixture.detectChanges();

      expect(router.url).toBe('/menus');
      answer('GET', MENU_URL, [{ ...ADMIN, labelEn: 'System' }]);
      answer('GET', GROUPS_URL, [ADMIN]);
      expect(sidebarGroups()).toEqual(['系統管理 System']);
    });

    it('cannot save a group that failed to load', async () => {
      await open('/menus/groups/4/edit');
      answer('GET', `${GROUPS_URL}/4`, null, 404);

      expect(element().textContent).toContain('找不到資料');
      expect(find<HTMLButtonElement>('button[type="submit"]').disabled).toBeTrue();
    });
  });

  describe('deleting a group', () => {
    const toasts = () => texts('.p-toast-detail');

    async function confirmDeleteOfSecondGroup(): Promise<void> {
      await open('/menus');
      answer('GET', GROUPS_URL, [ADMIN, { ...EMPTY, labelZh: '<b>報表' }]);
      element().querySelectorAll<HTMLButtonElement>('button[aria-label="刪除群組"]')[1].click();
      fixture.detectChanges();
      expect(find('.p-confirmdialog-message').textContent).toContain('「<b>報表 Reports」');
      http.expectNone(`${GROUPS_URL}/4`);
      find('.p-confirmdialog-accept-button').click();
    }

    it('asks first, then deletes and reloads the tree and the sidebar', async () => {
      await confirmDeleteOfSecondGroup();

      answer('DELETE', `${GROUPS_URL}/4`, null, 204);
      answer('GET', MENU_URL, [{ ...ADMIN, labelEn: 'System' }]);
      answer('GET', GROUPS_URL, [ADMIN]);

      expect(texts('.group h2')).toEqual(['系統管理 Admin']);
      expect(sidebarGroups()).toEqual(['系統管理 System']);
    });

    it('shows the reason when the group still has items', async () => {
      await confirmDeleteOfSecondGroup();

      answer('DELETE', `${GROUPS_URL}/4`, { detail: '此群組仍有選單項目，無法刪除。' }, 409);

      expect(toasts()).toEqual(['此群組仍有選單項目，無法刪除。']);
      expect(texts('.group h2').length).toBe(2);
    });
  });
});
