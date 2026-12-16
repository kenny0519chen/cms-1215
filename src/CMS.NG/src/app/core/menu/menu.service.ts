import { HttpClient } from '@angular/common/http';
import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { AuthService } from '@core/auth/auth.service';
import { showHttpError } from '@core/utils/http-error.util';
import { environment } from '@env/environment';
import { MessageService } from 'primeng/api';
import { Subscription } from 'rxjs';
import { MenuGroup } from './menu.model';

/** The sidebar menu of the signed-in user. It loads at sign-in and empties at sign-out. */
@Injectable({ providedIn: 'root' })
export class MenuService {
  private readonly http = inject(HttpClient);
  private readonly messages = inject(MessageService);

  private readonly state = signal<MenuGroup[]>([]);
  private request?: Subscription;

  readonly groups = this.state.asReadonly();

  constructor() {
    const auth = inject(AuthService);
    // Keyed on the token, so that renaming the user does not reload the menu.
    const token = computed(() => auth.profile()?.accessToken);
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
