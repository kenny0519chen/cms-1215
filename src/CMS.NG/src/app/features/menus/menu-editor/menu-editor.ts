import { Component, inject, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MenuGroup } from '@core/menu/menu.model';
import { MenuService } from '@core/menu/menu.service';
import { escapeHtml } from '@core/utils/html.util';
import { showHttpError } from '@core/utils/http-error.util';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { MenuGroupService } from '../menu-group.service';

@Component({
  selector: 'app-menu-editor',
  imports: [RouterLink, ButtonModule],
  templateUrl: './menu-editor.html',
  styleUrl: './menu-editor.scss',
})
export class MenuEditor implements OnInit {
  private readonly service = inject(MenuGroupService);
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
    this.confirmation.confirm({
      header: '刪除選單群組',
      message: `確定要刪除群組「${escapeHtml(name)}」？`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: '刪除',
      rejectLabel: '取消',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { severity: 'secondary' },
      accept: () => this.delete(group.pkid, name),
    });
  }

  private delete(pkid: number, name: string): void {
    this.service.delete(pkid).subscribe({
      next: () => {
        this.messages.add({ severity: 'success', summary: '已刪除', detail: name });
        this.menu.load();
        this.load();
      },
      error: (error) => showHttpError(this.messages, '刪除失敗', error),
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
