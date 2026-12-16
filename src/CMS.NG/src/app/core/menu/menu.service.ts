import { HttpClient } from '@angular/common/http';
import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { AuthService } from '@core/auth/auth.service';
import { showHttpError } from '@core/utils/http-error.util';
import { environment } from '@env/environment';
import { MessageService } from 'primeng/api';
import { Subscription } from 'rxjs';
import { isAdminOnlyPage } from './app-pages';
import { MenuGroup } from './menu.model';

/** The sidebar menu of the signed-in user. It loads at sign-in and empties at sign-out. */
@Injectable({ providedIn: 'root' })
export class MenuService {
  private readonly http = inject(HttpClient);
  private readonly messages = inject(MessageService);
  private readonly auth = inject(AuthService);

  private readonly state = signal<MenuGroup[]>([]);
  private request?: Subscription;

  /**
   * The menu to show. A granted item can later be re-routed to an Admin-only page, and only the frontend knows
   * which pages those are, so they are dropped here for everyone else, along with groups left empty.
   */
  readonly groups = computed(() => {
    const groups = this.state();
    if (this.auth.isAdmin()) return groups;
    return groups
      .map((group) => ({ ...group, items: group.items.filter((item) => !isAdminOnlyPage(item.route)) }))
      .filter((group) => group.items.length > 0);
  });

  constructor() {
    // Keyed on the token, so that renaming the user does not reload the menu.
    const token = computed(() => this.auth.profile()?.accessToken);
    effect(() => {
      const signedIn = token() !== undefined;
      untracked(() => (signedIn ? this.load() : this.clear()));
    });
  }

  /** Fetches the menu again, dropping the answer to any earlier call. A failed load leaves the menu empty. */
  load(): void {
    this.request?.unsubscribe();
    this.request = this.http.get<MenuGroup[]>(`${environment.apiUrl}/menu`).subscribe({
      next: (groups) => this.state.set(groups),
      error: (error: unknown) => {
        this.state.set([]);
        showHttpError(this.messages, '無法載入選單', error);
      },
    });
  }

  /** Forgets the menu, so the next user never sees it. */
  private clear(): void {
    this.request?.unsubscribe();
    this.state.set([]);
  }
}
