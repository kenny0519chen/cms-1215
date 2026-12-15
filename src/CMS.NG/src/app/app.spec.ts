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

  it('shows the PublishStatus link', () => {
    const link = render().querySelector('a.nav-item[href="/publish-statuses"]');

    expect(link?.textContent).toContain('發布狀態 PublishStatus');
  });

  it('collapses and expands a group', async () => {
    const element = render();
    const group = element.querySelector<HTMLButtonElement>('.nav-group')!;

    group.click();
    TestBed.tick();
    expect(element.querySelector('a.nav-item')).toBeNull();

    group.click();
    TestBed.tick();
    expect(element.querySelector('a.nav-item')).not.toBeNull();
  });
});
