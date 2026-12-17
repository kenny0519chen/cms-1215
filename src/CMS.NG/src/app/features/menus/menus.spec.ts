import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { authInterceptor } from '@core/auth/auth.interceptor';
import { signIn } from '@core/auth/auth.testing.spec';
import { provideNoRowAudit } from '@core/components/row-audit-badge/row-audit.testing.spec';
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
  items: [
    { pkid: 8, menuGroupId: 1, labelZh: '選單管理', labelEn: 'Menu', route: '/menus', icon: 'pi pi-bars', isPublic: false },
  ],
};
const EMPTY: MenuGroup = { pkid: 4, labelZh: '報表', labelEn: 'Reports', icon: 'pi pi-chart-bar', items: [] };

describe('Menu editor', () => {
  let fixture: ComponentFixture<App>;
  let http: HttpTestingController;
  let router: Router;

  beforeEach(() => sessionStorage.clear());
  afterEach(() => sessionStorage.clear());

  /**
   * The whole app, signed in and on the given page, with the sidebar's menu answered.
   * History badges stay silent unless `rowAudit` asks for their requests.
   */
  async function open(url: string, roles = ['Admin'], rowAudit = false): Promise<void> {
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
        ...(rowAudit ? [] : [provideNoRowAudit()]),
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

  function type(selector: string, value: string): void {
    const input = find<HTMLInputElement>(selector);
    input.value = value;
    input.dispatchEvent(new Event('input'));
  }

  /** Opens a p-select and returns what it offers. */
  function openSelect(selector: string): string[] {
    find(selector).click();
    fixture.detectChanges();
    return Array.from(document.querySelectorAll('.p-select-option'), (o) => o.getAttribute('aria-label')!);
  }

  function pick(selector: string, option: string): void {
    openSelect(selector);
    document.querySelector<HTMLElement>(`.p-select-option[aria-label="${option}"]`)!.click();
    fixture.detectChanges();
  }

  const pickIcon = (name: string) => pick('#icon', name);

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
  const ITEMS_URL = `${environment.apiUrl}/menu-items`;
  const COURSES = {
    pkid: 12,
    menuGroupId: 4,
    labelZh: '課程',
    labelEn: 'Course',
    route: '/courses',
    icon: 'pi pi-book',
    isPublic: true,
  };
  const REPORTS: MenuGroup = { ...EMPTY, items: [COURSES] };

  const publicBox = () => find<HTMLInputElement>('#isPublic');

  function tick(): void {
    publicBox().click();
    fixture.detectChanges();
  }

  async function settle(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
  }

  describe('adding an item', () => {
    async function openNewItem(): Promise<void> {
      await open('/menus/items/new');
      answer('GET', GROUPS_URL, [ADMIN, EMPTY]);
    }

    it('is reached from the tree, saves, returns to the tree and reloads the sidebar', async () => {
      await open('/menus');
      answer('GET', GROUPS_URL, [ADMIN, EMPTY]);
      await click('a[href="/menus/items/new"]');
      answer('GET', GROUPS_URL, [ADMIN, EMPTY]);

      expect(find('h1').textContent).toContain('新增選單項目');
      expect(element().querySelector('app-row-audit-badge')).toBeNull();
      type('#labelZh', ' 課程 ');
      type('#labelEn', ' Course ');
      pick('#route', '課程 Course /courses');
      pickIcon('pi pi-book');
      pick('#menuGroupId', '報表 Reports');
      tick();
      await submit();

      const request = http.expectOne({ method: 'POST', url: ITEMS_URL });
      expect(request.request.body).toEqual({ ...COURSES, pkid: 0 });
      request.flush(COURSES, { status: 201, statusText: 'Created' });
      await settle();

      expect(router.url).toBe('/menus');
      answer('GET', MENU_URL, [ADMIN, REPORTS]);
      answer('GET', GROUPS_URL, [ADMIN, REPORTS]);
      expect(sidebarGroups()).toEqual(['系統管理 Admin', '報表 Reports']);
    });

    it('offers the existing pages and marks the Admin-only ones', async () => {
      await openNewItem();

      expect(openSelect('#route')).toEqual([
        '角色 AppRole /app-roles（限 Admin）',
        '使用者 AppUser /app-users（限 Admin）',
        '發布狀態 PublishStatus /publish-statuses（限 Admin）',
        '選單管理 Menu /menus（限 Admin）',
        '選單授權 Menu Permission /menu-permissions（限 Admin）',
        '合作廠商 Partner /partners',
        '課程群組 Course Group /course-groups',
        '課程 Course /courses',
        '上稿作業 FeaturedPromoItem /featured-promo-items',
        'Token 用量 Token Usage /token-usage',
      ]);
    });

    it('cannot make an Admin-only page visible to all', async () => {
      await openNewItem();
      type('#labelZh', '使用者');
      type('#labelEn', 'AppUser');
      pickIcon('pi pi-users');
      pick('#menuGroupId', '系統管理 Admin');
      tick();
      expect(publicBox().checked).toBeTrue();

      pick('#route', '使用者 AppUser /app-users（限 Admin）');
      await fixture.whenStable();
      fixture.detectChanges();

      expect(publicBox().checked).toBeFalse();
      expect(publicBox().disabled).toBeTrue();
      pick('#route', '課程 Course /courses');
      expect(publicBox().disabled).toBeFalse();
      pick('#route', '使用者 AppUser /app-users（限 Admin）');
      await submit();
      expect(http.expectOne({ method: 'POST', url: ITEMS_URL }).request.body.isPublic).toBeFalse();
    });

    it('needs both labels, a route, an icon and a group', async () => {
      await openNewItem();

      await submit();

      http.expectNone(ITEMS_URL);
      expect(texts('.field .error')).toEqual([
        '必填，最多 50 字。',
        '必填，最多 50 字。',
        '請選擇路由。',
        '請選擇圖示。',
        '請選擇群組。',
      ]);
    });

    it('shows why the server refused and stays on the form', async () => {
      await openNewItem();
      type('#labelZh', '課程');
      type('#labelEn', 'Course');
      pick('#route', '課程 Course /courses');
      pickIcon('pi pi-book');
      pick('#menuGroupId', '報表 Reports');
      await submit();

      answer('POST', ITEMS_URL, { detail: '此路由已被其他選單項目使用。' }, 409);

      expect(texts('.p-toast-detail')).toEqual(['此路由已被其他選單項目使用。']);
      expect(router.url).toBe('/menus/items/new');
      expect(find<HTMLButtonElement>('button[type="submit"]').disabled).toBeFalse();
    });
  });

  describe('editing an item', () => {
    it('loads the item, shows its history badge, moves it and reloads the sidebar', async () => {
      await open('/menus');
      answer('GET', GROUPS_URL, [ADMIN, REPORTS]);
      await click('a[href="/menus/items/12/edit"]');
      answer('GET', GROUPS_URL, [ADMIN, REPORTS]);
      answer('GET', `${ITEMS_URL}/12`, COURSES);

      expect(find('h1').textContent).toContain('編輯選單項目');
      expect(element().querySelector('.actions app-row-audit-badge')).not.toBeNull();
      expect(find<HTMLInputElement>('#labelZh').value).toBe('課程');
      expect(find('#route').textContent).toContain('課程 Course /courses');
      expect(find('#menuGroupId').textContent).toContain('報表 Reports');
      expect(publicBox().checked).toBeTrue();
      pick('#menuGroupId', '系統管理 Admin');
      await submit();

      const request = http.expectOne({ method: 'PUT', url: ITEMS_URL });
      expect(request.request.body).toEqual({ ...COURSES, menuGroupId: 1 });
      request.flush(null, { status: 204, statusText: 'No Content' });
      await settle();

      expect(router.url).toBe('/menus');
      answer('GET', MENU_URL, [{ ...ADMIN, labelEn: 'System' }]);
      answer('GET', GROUPS_URL, [ADMIN]);
      expect(sidebarGroups()).toEqual(['系統管理 System']);
    });

    it('unticks "visible to all" on a stored Admin-only item and saves it so', async () => {
      const stored = { ...COURSES, route: '/app-users' };
      await open('/menus/items/12/edit');
      answer('GET', GROUPS_URL, [ADMIN, REPORTS]);
      answer('GET', `${ITEMS_URL}/12`, stored);
      await settle();

      expect(publicBox().checked).toBeFalse();
      expect(publicBox().disabled).toBeTrue();
      await submit();

      const request = http.expectOne({ method: 'PUT', url: ITEMS_URL });
      expect(request.request.body).toEqual({ ...stored, isPublic: false });
    });

    it('cannot save an item that failed to load', async () => {
      await open('/menus/items/12/edit');
      answer('GET', GROUPS_URL, [ADMIN]);
      answer('GET', `${ITEMS_URL}/12`, null, 404);

      expect(element().textContent).toContain('找不到資料');
      expect(find<HTMLButtonElement>('button[type="submit"]').disabled).toBeTrue();
    });
  });

  describe('deleting an item', () => {
    async function confirmDelete(): Promise<void> {
      await open('/menus');
      answer('GET', GROUPS_URL, [ADMIN, REPORTS]);
      element().querySelectorAll<HTMLButtonElement>('button[aria-label="刪除項目"]')[1].click();
      fixture.detectChanges();
      expect(find('.p-confirmdialog-message').textContent).toContain('「課程 Course」');
      http.expectNone(`${ITEMS_URL}/12`);
      find('.p-confirmdialog-accept-button').click();
    }

    it('asks first, then deletes and reloads the tree and the sidebar', async () => {
      await confirmDelete();

      answer('DELETE', `${ITEMS_URL}/12`, null, 204);
      answer('GET', MENU_URL, [{ ...ADMIN, labelEn: 'System' }]);
      answer('GET', GROUPS_URL, [ADMIN, EMPTY]);

      expect(texts('li').length).toBe(1);
      expect(sidebarGroups()).toEqual(['系統管理 System']);
    });

    it('shows the reason when the server refuses', async () => {
      await confirmDelete();

      answer('DELETE', `${ITEMS_URL}/12`, { detail: '選單管理項目不可刪除。' }, 409);

      expect(texts('.p-toast-detail')).toEqual(['選單管理項目不可刪除。']);
      expect(texts('li').length).toBe(2);
    });
  });

  describe('history badge', () => {
    const auditUrl = (table: string, pkid: number) =>
      `${environment.apiUrl}/rowaudit?tableName=${table}&pkid=${pkid}`;

    it('asks for the trail of the group being edited', async () => {
      await open('/menus/groups/4/edit', ['Admin'], true);
      answer('GET', `${GROUPS_URL}/4`, EMPTY);

      answer('GET', auditUrl('MenuGroup', 4), []);
    });

    it('asks for the trail of the item being edited', async () => {
      await open('/menus/items/12/edit', ['Admin'], true);
      answer('GET', GROUPS_URL, [REPORTS]);
      answer('GET', `${ITEMS_URL}/12`, COURSES);

      answer('GET', auditUrl('MenuItem', 12), []);
    });
  });

  describe('reordering', () => {
    const BOOKS = { ...COURSES, pkid: 13, labelZh: '書籍', labelEn: 'Book', route: '/partners' };
    const TWO: MenuGroup = { ...EMPTY, items: [COURSES, BOOKS] };
    const buttons = (label: string) =>
      Array.from(element().querySelectorAll<HTMLButtonElement>(`button[aria-label="${label}"]`));
    const disabled = (label: string) => buttons(label).map((button) => button.disabled);

    async function openTree(): Promise<void> {
      await open('/menus');
      answer('GET', GROUPS_URL, [ADMIN, TWO]);
    }

    it('cannot move the first of its siblings up or the last one down', async () => {
      await openTree();

      expect(disabled('上移群組')).toEqual([true, false]);
      expect(disabled('下移群組')).toEqual([false, true]);
      // One item in the first group, two in the second.
      expect(disabled('上移項目')).toEqual([true, true, false]);
      expect(disabled('下移項目')).toEqual([true, false, true]);
    });

    for (const [label, index, url] of [
      ['上移群組', 1, `${GROUPS_URL}/4/move-up`],
      ['下移群組', 0, `${GROUPS_URL}/1/move-down`],
      ['上移項目', 2, `${ITEMS_URL}/13/move-up`],
      ['下移項目', 1, `${ITEMS_URL}/12/move-down`],
    ] as const) {
      it(`${label} saves the move and reloads the tree and the sidebar`, async () => {
        await openTree();

        buttons(label)[index].click();
        answer('POST', url, null, 204);
        answer('GET', MENU_URL, [TWO, ADMIN]);
        answer('GET', GROUPS_URL, [TWO, ADMIN]);

        expect(texts('.group h2')).toEqual(['報表 Reports', '系統管理 Admin']);
        expect(sidebarGroups()).toEqual(['報表 Reports', '系統管理 Admin']);
      });
    }

    it('reports a failed move and shows the tree as it now is', async () => {
      await openTree();

      buttons('上移項目')[2].click();
      answer('POST', `${ITEMS_URL}/13/move-up`, { detail: '找不到資料' }, 404);
      answer('GET', MENU_URL, [ADMIN]);
      answer('GET', GROUPS_URL, [ADMIN, REPORTS]);

      expect(texts('.p-toast-summary')).toEqual(['移動失敗']);
      expect(texts('li').length).toBe(2);
    });
  });
});
