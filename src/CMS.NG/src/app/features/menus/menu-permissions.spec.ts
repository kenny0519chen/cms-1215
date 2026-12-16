import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { authInterceptor } from '@core/auth/auth.interceptor';
import { signIn } from '@core/auth/auth.testing.spec';
import { MenuGroup, MenuItem } from '@core/menu/menu.model';
import { environment } from '@env/environment';
import { ConfirmationService, MessageService } from 'primeng/api';
import { App } from '../../app';
import { routes } from '../../app.routes';

const MENU_URL = `${environment.apiUrl}/menu`;
const GROUPS_URL = `${environment.apiUrl}/menu-groups`;
const ROLES_URL = `${environment.apiUrl}/lookups/app-roles`;
const URL = `${environment.apiUrl}/menu-permissions`;

function item(pkid: number, menuGroupId: number, labelZh: string, route: string, isPublic = false): MenuItem {
  return { pkid, menuGroupId, labelZh, labelEn: `E${pkid}`, route, icon: 'pi pi-box', isPublic };
}

const TREE: MenuGroup[] = [
  {
    pkid: 1,
    labelZh: '系統管理',
    labelEn: 'Admin',
    icon: 'pi pi-shield',
    items: [item(2, 1, '使用者', '/app-users')],
  },
  {
    pkid: 2,
    labelZh: '課程管理',
    labelEn: 'Course',
    icon: 'pi pi-book',
    // Pages that are not Admin-only; one of them visible to all.
    items: [item(5, 2, '合作廠商', '/partners'), item(6, 2, '課程群組', '/course-groups'), item(7, 2, '課程', '/courses', true)],
  },
];

const ROLES = [
  { roleId: 'Admin', roleName: '管理員' },
  { roleId: 'Editor', roleName: '編輯' },
  { roleId: 'Auditor', roleName: '稽核' },
];

describe('Menu permissions', () => {
  let fixture: ComponentFixture<App>;
  let http: HttpTestingController;
  let router: Router;

  beforeEach(() => sessionStorage.clear());
  afterEach(() => sessionStorage.clear());

  const element = () => fixture.nativeElement as HTMLElement;
  const find = <T extends HTMLElement = HTMLElement>(selector: string) => element().querySelector<T>(selector)!;
  const texts = (selector: string) => Array.from(element().querySelectorAll(selector), (e) => e.textContent?.trim());

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
  }

  async function answer(method: string, url: string, body: unknown = null, status = 200): Promise<void> {
    const request = http.expectOne({ method, url });
    request.flush(body as object, { status, statusText: status < 400 ? 'OK' : 'Error' });
    await settle();
  }

  /** The whole app, signed in and on the page. */
  async function open(roles = ['Admin']): Promise<void> {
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
    http.expectOne(MENU_URL).flush([]);
    await router.navigateByUrl('/menu-permissions');
    await settle();
  }

  async function openWithTree(): Promise<void> {
    await open();
    await answer('GET', ROLES_URL, ROLES);
    await answer('GET', GROUPS_URL, TREE);
  }

  async function pickRole(label: string): Promise<void> {
    find('#role').click();
    fixture.detectChanges();
    document.querySelector<HTMLElement>(`.p-select-option[aria-label="${label}"]`)!.click();
    await settle();
  }

  async function openForEditor(grants: number[] = []): Promise<void> {
    await openWithTree();
    await pickRole('編輯（Editor）');
    await answer('GET', `${URL}/Editor`, grants);
  }

  const itemBox = (pkid: number) => find<HTMLInputElement>(`#item-${pkid}`);
  const groupBox = (pkid: number) => find<HTMLInputElement>(`#group-${pkid}`);
  const saveButton = () => find<HTMLButtonElement>('.actions button');
  const ticked = () => [2, 5, 6, 7].filter((pkid) => itemBox(pkid).checked);
  const locked = () => [2, 5, 6, 7].filter((pkid) => itemBox(pkid).disabled);

  async function click(box: HTMLInputElement): Promise<void> {
    box.click();
    await settle();
  }

  async function save(): Promise<number[]> {
    saveButton().click();
    const request = http.expectOne({ method: 'PUT', url: `${URL}/Editor` });
    const ids: number[] = request.request.body.menuItemIds;
    request.flush(null, { status: 204, statusText: 'No Content' });
    await settle();
    return [...ids].sort((a, b) => a - b);
  }

  it('sends users who are not Admin away', async () => {
    await open(['Editor']);

    expect(router.url).toBe('/courses');
    http.expectNone(ROLES_URL);
  });

  it('shows the menu tree once a role is picked, with what the role sees ticked', async () => {
    await openWithTree();
    expect(find('h1').textContent).toContain('選單授權 Menu Permission');
    expect(element().querySelector('#item-5')).toBeNull();
    expect(saveButton().disabled).toBeTrue();

    await pickRole('編輯（Editor）');
    expect(saveButton().disabled).toBeTrue();
    await answer('GET', `${URL}/Editor`, [5]);

    expect(texts('.group h2')).toEqual(['系統管理 Admin', '課程管理 Course']);
    expect(texts('.group li label')).toEqual(['使用者 E2', '合作廠商 E5', '課程群組 E6', '課程 E7']);
    expect(ticked()).toEqual([5, 7]);
    expect(saveButton().disabled).toBeFalse();
  });

  it('keeps items visible to all and Admin-only pages read-only, and says why', async () => {
    await openForEditor();

    expect(locked()).toEqual([2, 7]);
    expect(ticked()).toEqual([7]);
    const reasons = Array.from(element().querySelectorAll('.group li'), (li) => li.querySelector('.reason')?.textContent);
    expect(reasons).toEqual(['限 Admin', undefined, undefined, '所有登入者可見']);
    expect(groupBox(1).disabled).toBeTrue();
  });

  it('saves the ticked items as a whole and reloads the sidebar', async () => {
    await openForEditor([5]);

    await click(itemBox(5));
    await click(itemBox(6));

    expect(await save()).toEqual([6]);
    await answer('GET', MENU_URL, [TREE[1]]);
    expect(texts('.nav-group')).toEqual(['課程管理 Course']);
    expect(texts('.p-toast-summary')).toEqual(['已儲存']);
    expect(ticked()).toEqual([6, 7]);
  });

  it('ticks and unticks every grantable item of a group at once', async () => {
    await openForEditor([5]);
    expect(groupBox(2).checked).toBeFalse();

    await click(groupBox(2));

    expect(ticked()).toEqual([5, 6, 7]);
    expect(groupBox(2).checked).toBeTrue();
    // The public item is not granted by it.
    expect(await save()).toEqual([5, 6]);
    await answer('GET', MENU_URL, []);

    await click(groupBox(2));

    expect(ticked()).toEqual([7]);
    expect(await save()).toEqual([]);
    await answer('GET', MENU_URL, []);
  });

  it('leaves existing grants of public items alone and drops those of Admin-only pages', async () => {
    await openForEditor([2, 7]);

    expect(ticked()).toEqual([7]);
    expect(await save()).toEqual([7]);
    await answer('GET', MENU_URL, []);
  });

  it('shows the Admin role with everything ticked and nothing to change', async () => {
    await open();
    await answer('GET', ROLES_URL, ROLES);
    const empty: MenuGroup = { pkid: 3, labelZh: '報表', labelEn: 'Reports', icon: 'pi pi-box', items: [] };
    await answer('GET', GROUPS_URL, [...TREE, empty]);

    await pickRole('管理員（Admin）');

    http.expectNone(`${URL}/Admin`);
    expect(ticked()).toEqual([2, 5, 6, 7]);
    expect(locked()).toEqual([2, 5, 6, 7]);
    expect(groupBox(1).disabled).toBeTrue();
    expect(groupBox(2).disabled).toBeTrue();
    expect(groupBox(2).checked).toBeTrue();
    // Admin has everything, a group with nothing in it yet included.
    expect(groupBox(3).checked).toBeTrue();
    expect(groupBox(3).disabled).toBeTrue();
    expect(saveButton().disabled).toBeTrue();
  });

  it('leaves the box of an empty group unticked for other roles', async () => {
    await open();
    await answer('GET', ROLES_URL, ROLES);
    await answer('GET', GROUPS_URL, [{ ...TREE[0], items: [] }]);
    await pickRole('編輯（Editor）');
    await answer('GET', `${URL}/Editor`, []);

    expect(groupBox(1).checked).toBeFalse();
    expect(groupBox(1).disabled).toBeTrue();
  });

  it('drops the answer for a role that is no longer picked', async () => {
    await openWithTree();
    await pickRole('編輯（Editor）');
    const stale = http.expectOne(`${URL}/Editor`);

    await pickRole('稽核（Auditor）');
    await answer('GET', `${URL}/Auditor`, [6]);

    expect(stale.cancelled).toBeTrue();
    expect(ticked()).toEqual([6, 7]);
  });

  it('cannot save when the grants failed to load', async () => {
    await openWithTree();
    await pickRole('編輯（Editor）');

    await answer('GET', `${URL}/Editor`, null, 404);

    expect(element().querySelector('#item-5')).toBeNull();
    expect(saveButton().disabled).toBeTrue();
    expect(texts('.p-toast-summary')).toEqual(['載入失敗']);
  });

  it('shows why a save was refused and keeps the ticks', async () => {
    await openForEditor();
    await click(itemBox(5));

    saveButton().click();
    await answer('PUT', `${URL}/Editor`, { detail: '部分選單項目已不存在，請重新整理。' }, 409);

    expect(texts('.p-toast-detail')).toEqual(['部分選單項目已不存在，請重新整理。']);
    expect(ticked()).toEqual([5, 7]);
    expect(saveButton().disabled).toBeFalse();
    http.expectNone(MENU_URL);
  });
});
