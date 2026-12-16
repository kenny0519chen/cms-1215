import { HttpClient } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';
import { environment } from '@env/environment';
import { tap } from 'rxjs';
import { ChangePasswordRequest, LoginRequest, ProfileResponse, UserProfile } from './auth.model';

/** Session storage (not local storage): the sign-in ends with the tab. */
export const PROFILE_KEY = 'cms.profile';

/** Reads the roles from the `role` claim of a JWT; one role is a string, several are an array. */
export function rolesFromToken(token: string | undefined): string[] {
  try {
    const payload = token?.split('.')[1];
    if (!payload) return [];
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/');
    const json = new TextDecoder().decode(Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)));
    const role = (JSON.parse(json) as { role?: string | string[] }).role;
    return role === undefined ? [] : Array.isArray(role) ? role : [role];
  } catch {
    return [];
  }
}

function readProfile(): UserProfile | null {
  try {
    const profile = JSON.parse(sessionStorage.getItem(PROFILE_KEY) ?? 'null') as UserProfile | null;
    return profile?.accessToken ? profile : null;
  } catch {
    return null;
  }
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);

  private readonly state = signal<UserProfile | null>(readProfile());

  readonly profile = this.state.asReadonly();
  readonly userName = computed(() => this.state()?.userName ?? '');
  readonly roles = computed(() => rolesFromToken(this.state()?.accessToken));
  readonly isAdmin = computed(() => this.roles().includes('Admin'));

  /** The token is always read from session storage, so it also reflects changes made in the same tab elsewhere. */
  get token(): string | null {
    return readProfile()?.accessToken ?? null;
  }

  login(request: LoginRequest) {
    return this.http.post<UserProfile>(`${environment.apiUrl}/Auth/login`, request).pipe(
      tap((profile) => {
        sessionStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
        this.state.set(profile);
      }),
    );
  }

  /**
   * Changes the UserName of the signed-in user (the server takes the UserId from the token). On success the
   * name is refreshed in the app shell and in session storage; the token and the UserId are kept as they are.
   */
  updateProfile(userName: string) {
    return this.http.put<ProfileResponse>(`${environment.apiUrl}/Auth/profile`, { userName }).pipe(
      tap((saved) => {
        const current = readProfile();
        if (!current) return;
        const next: UserProfile = { ...current, userName: saved.userName };
        sessionStorage.setItem(PROFILE_KEY, JSON.stringify(next));
        this.state.set(next);
      }),
    );
  }

  /** Changes the password of the signed-in user (the server takes the UserId from the token). */
  changePassword(request: ChangePasswordRequest) {
    return this.http.post<void>(`${environment.apiUrl}/Auth/change-password`, request);
  }

  /** Clears session storage and returns to the Login page. */
  logout(): void {
    sessionStorage.clear();
    this.state.set(null);
    void this.router.navigateByUrl('/login');
  }
}
