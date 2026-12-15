import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { App } from './app';

describe('App', () => {
  function render(): HTMLElement {
    TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter([]), provideNoopAnimations(), MessageService, ConfirmationService],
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
});
