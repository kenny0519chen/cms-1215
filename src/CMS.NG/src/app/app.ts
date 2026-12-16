import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '@core/auth/auth.service';
import { ConfirmDialog } from 'primeng/confirmdialog';
import { Toast } from 'primeng/toast';

interface NavGroup {
  label: string;
  icon: string;
  items: { label: string; icon: string; route: string }[];
  /** Shown only to users whose roles include "Admin". */
  adminOnly?: boolean;
}

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, Toast, ConfirmDialog],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  protected readonly auth = inject(AuthService);

  protected readonly navGroups: NavGroup[] = [
    {
      label: '系統管理 Admin',
      icon: 'pi pi-shield',
      adminOnly: true,
      items: [
        { label: '角色 AppRole', icon: 'pi pi-id-card', route: '/app-roles' },
        { label: '使用者 AppUser', icon: 'pi pi-users', route: '/app-users' },
        { label: '發布狀態 PublishStatus', icon: 'pi pi-flag', route: '/publish-statuses' },
      ],
    },
    {
      label: '課程管理 Course',
      icon: 'pi pi-book',
      items: [
        { label: '合作廠商 Partner', icon: 'pi pi-building', route: '/partners' },
        { label: '課程群組 Course Group', icon: 'pi pi-sitemap', route: '/course-groups' },
        { label: '課程 Course', icon: 'pi pi-graduation-cap', route: '/courses' },
      ],
    },
    {
      label: '首頁 Home',
      icon: 'pi pi-home',
      items: [
        { label: '上稿作業 FeaturedPromoItem', icon: 'pi pi-megaphone', route: '/featured-promo-items' },
      ],
    },
  ];

  /** The groups this user may see; roles come from the stored token, not from an API call. */
  protected readonly visibleGroups = computed(() =>
    this.navGroups.filter((group) => !group.adminOnly || this.auth.isAdmin()),
  );

  protected readonly sidebarCollapsed = signal(false);
  protected readonly openGroups = signal(new Set(this.navGroups.map((group) => group.label)));

  protected toggleGroup(label: string): void {
    // Expanding the sidebar reveals the group that was clicked.
    if (this.sidebarCollapsed()) {
      this.sidebarCollapsed.set(false);
      this.openGroups.update((open) => new Set(open).add(label));
      return;
    }
    this.openGroups.update((open) => {
      const next = new Set(open);
      if (!next.delete(label)) next.add(label);
      return next;
    });
  }
}
