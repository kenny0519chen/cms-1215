import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { isAdminOnlyPage } from '@core/menu/app-pages';
import { MenuGroup, MenuItem } from '@core/menu/menu.model';
import { MenuService } from '@core/menu/menu.service';
import { LookupService } from '@core/services/lookup.service';
import { showHttpError } from '@core/utils/http-error.util';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { Checkbox } from 'primeng/checkbox';
import { Select } from 'primeng/select';
import { Subscription } from 'rxjs';
import { MenuGroupService } from '../menu-group.service';
import { MenuPermissionService } from '../menu-permission.service';

/** The role that sees every item without a grant. */
const ADMIN_ROLE = 'Admin';

interface ItemNode {
  item: MenuItem;
  checked: boolean;
  /** Ticking it would change nothing, or is not allowed. */
  locked: boolean;
  reason: string | null;
}

interface GroupNode {
  group: MenuGroup;
  checked: boolean;
  partial: boolean;
  locked: boolean;
  items: ItemNode[];
}

@Component({
  selector: 'app-menu-permissions',
  imports: [FormsModule, ButtonModule, Checkbox, Select],
  templateUrl: './menu-permissions.html',
  styleUrl: './menu-permissions.scss',
})
export class MenuPermissions implements OnInit {
  private readonly service = inject(MenuPermissionService);
  private readonly groupService = inject(MenuGroupService);
  private readonly lookups = inject(LookupService);
  private readonly menu = inject(MenuService);
  private readonly messages = inject(MessageService);

  readonly roles = signal<{ roleId: string; label: string }[]>([]);
  private readonly groups = signal<MenuGroup[]>([]);
  readonly roleId = signal<string | null>(null);
  readonly isAdminRole = computed(() => this.roleId() === ADMIN_ROLE);
  /** The role's grants as ticked on the page; null until they have loaded. */
  private readonly granted = signal<ReadonlySet<number> | null>(null);
  readonly saving = signal(false);
  private request?: Subscription;

  readonly tree = computed<GroupNode[]>(() => {
    const granted = this.granted();
    if (!granted) return [];
    const admin = this.isAdminRole();

    return this.groups().map((group) => {
      const items = group.items.map((item): ItemNode => {
        const adminOnly = isAdminOnlyPage(item.route);
        return {
          item,
          checked: admin || item.isPublic || (!adminOnly && granted.has(item.pkid)),
          locked: admin || item.isPublic || adminOnly,
          reason: admin ? null : item.isPublic ? '所有登入者可見' : adminOnly ? '限 Admin' : null,
        };
      });
      // The group's box stands for its grantable items; without any, it only mirrors what is shown.
      // Admin has everything, so its box is ticked even while the group is empty.
      const grantable = items.filter((node) => !node.locked);
      const counted = grantable.length ? grantable : items;
      const checked = admin || (counted.length > 0 && counted.every((node) => node.checked));
      return {
        group,
        checked,
        partial: !checked && counted.some((node) => node.checked),
        locked: !grantable.length,
        items,
      };
    });
  });

  ngOnInit(): void {
    this.lookups.getAppRoles().subscribe({
      next: (roles) =>
        this.roles.set(roles.map((r) => ({ roleId: r.roleId, label: `${r.roleName}（${r.roleId}）` }))),
      error: (error) => showHttpError(this.messages, '載入失敗', error),
    });
    this.groupService.getAll().subscribe({
      next: (groups) => this.groups.set(groups),
      error: (error) => showHttpError(this.messages, '載入失敗', error),
    });
  }

  selectRole(roleId: string): void {
    this.request?.unsubscribe();
    this.roleId.set(roleId);
    this.granted.set(null);
    // Admin sees everything, so there is nothing to load.
    if (roleId === ADMIN_ROLE) {
      this.granted.set(new Set());
      return;
    }
    this.request = this.service.getGrants(roleId).subscribe({
      next: (ids) => this.granted.set(new Set(ids)),
      error: (error) => showHttpError(this.messages, '載入失敗', error),
    });
  }

  toggleItem(node: ItemNode): void {
    this.setGranted([node], !node.checked);
  }

  /** Ticks every grantable item now in the group, or unticks them all when they are all ticked. */
  toggleGroup(node: GroupNode): void {
    this.setGranted(
      node.items.filter((item) => !item.locked),
      !node.checked,
    );
  }

  save(): void {
    const roleId = this.roleId();
    const granted = this.granted();
    if (!roleId || !granted || this.isAdminRole() || this.saving()) return;

    // Grants of Admin-only pages are dropped. Those of public items are kept: they cannot be unticked here.
    const adminOnly = new Set(
      this.groups()
        .flatMap((group) => group.items)
        .filter((item) => isAdminOnlyPage(item.route))
        .map((item) => item.pkid),
    );
    const ids = [...granted].filter((id) => !adminOnly.has(id));

    this.saving.set(true);
    this.service.save(roleId, ids).subscribe({
      next: () => {
        this.saving.set(false);
        this.messages.add({ severity: 'success', summary: '已儲存', detail: '選單授權' });
        this.menu.load();
      },
      error: (error) => {
        this.saving.set(false);
        showHttpError(this.messages, '儲存失敗', error);
      },
    });
  }

  private setGranted(nodes: ItemNode[], value: boolean): void {
    this.granted.update((granted) => {
      const next = new Set(granted);
      for (const { item } of nodes) {
        if (value) next.add(item.pkid);
        else next.delete(item.pkid);
      }
      return next;
    });
  }
}
