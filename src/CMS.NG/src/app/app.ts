import { Component, inject, signal } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '@core/auth/auth.service';
import { MenuService } from '@core/menu/menu.service';
import { ConfirmDialog } from 'primeng/confirmdialog';
import { Toast } from 'primeng/toast';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, Toast, ConfirmDialog],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  protected readonly auth = inject(AuthService);
  protected readonly menu = inject(MenuService);

  protected readonly sidebarCollapsed = signal(false);
  /** Groups are open unless the user closed them. */
  protected readonly closedGroups = signal(new Set<number>());

  protected toggleGroup(pkid: number): void {
    // Expanding the sidebar reveals the group that was clicked.
    const reveal = this.sidebarCollapsed();
    this.sidebarCollapsed.set(false);
    this.closedGroups.update((closed) => {
      const next = new Set(closed);
      if (!next.delete(pkid) && !reveal) next.add(pkid);
      return next;
    });
  }
}
