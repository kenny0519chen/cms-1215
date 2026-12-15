import { AppRoleLookup } from '@core/services/lookup.service';

export interface AppUser {
  pkid: number;
  userId: string;
  userName: string;
  isActive: boolean;
  /** UTC, without a time zone suffix; null when the default password has never been changed. */
  passwordUpdatedTime: string | null;
  roleCount: number;
  /** Populated only when a single user is fetched. */
  roles: AppRoleLookup[];
}

export interface AppUserRequest {
  pkid: number;
  userId: string;
  userName: string;
  isActive: boolean;
  roleIds: string[];
}

export interface AppUserQuery {
  keyword: string | null;
  isActive: boolean | null;
}
