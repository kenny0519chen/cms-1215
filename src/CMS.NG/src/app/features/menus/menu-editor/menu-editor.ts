import { Component, inject, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MenuGroup, MenuItem } from '@core/menu/menu.model';
import { MenuService } from '@core/menu/menu.service';
import { escapeHtml } from '@core/utils/html.util';
import { showHttpError } from '@core/utils/http-error.util';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { Observable } from 'rxjs';
import { MoveDirection } from '../menu-group.model';
import { MenuGroupService } from '../menu-group.service';
import { MenuItemService } from '../menu-item.service';

@Component({
  selector: 'app-menu-editor',
  imports: [RouterLink, ButtonModule],
  templateUrl: './menu-editor.html',
  styleUrl: './menu-editor.scss',
})
export class MenuEditor implements OnInit {
  private readonly service = inject(MenuGroupService);
  private readonly itemService = inject(MenuItemService);
  private readonly messages = inject(MessageService);
  private readonly confirmation = inject(ConfirmationService);
  private readonly menu = inject(MenuService);

  readonly groups = signal<MenuGroup[]>([]);
  readonly loading = signal(true);

  ngOnInit(): void {
    this.load();
  }

  confirmDelete(group: MenuGroup): void {
    const name = `${group.labelZh} ${group.labelEn}`;
    this.confirmThenDelete('刪除選單群組', `確定要刪除群組「${escapeHtml(name)}」？`, name, () =>
      this.service.delete(group.pkid),
    );
  }

  confirmDeleteItem(item: MenuItem): void {
    const name = `${item.labelZh} ${item.labelEn}`;
    this.confirmThenDelete('刪除選單項目', `確定要刪除項目「${escapeHtml(name)}」？角色的授權會一併移除。`, name, () =>
      this.itemService.delete(item.pkid),
    );
  }

  moveGroup(group: MenuGroup, direction: MoveDirection): void {
    this.move(this.service.move(group.pkid, direction));
  }

  moveItem(item: MenuItem, direction: MoveDirection): void {
    this.move(this.itemService.move(item.pkid, direction));
  }

  /** A refused move means the tree is stale, so it is reloaded either way. */
  private move(request: Observable<void>): void {
    request.subscribe({
      next: () => this.reload(),
      error: (error) => {
        showHttpError(this.messages, '移動失敗', error);
        this.reload();
      },
    });
  }

  private reload(): void {
    this.menu.load();
    this.load();
  }

  private confirmThenDelete(header: string, message: string, name: string, remove: () => Observable<void>): void {
    this.confirmation.confirm({
      header,
      message,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: '刪除',
      rejectLabel: '取消',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { severity: 'secondary' },
      accept: () =>
        remove().subscribe({
          next: () => {
            this.messages.add({ severity: 'success', summary: '已刪除', detail: name });
            this.reload();
          },
          error: (error) => showHttpError(this.messages, '刪除失敗', error),
        }),
    });
  }
  private load(): void {
    this.loading.set(true);
    this.service.getAll().subscribe({
      next: (groups) => {
        this.groups.set(groups);
        this.loading.set(false);
      },
      error: (error) => {
        this.loading.set(false);
        showHttpError(this.messages, '載入失敗', error);
      },
    });
  }
}
