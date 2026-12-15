import { AppUserLookup } from '@core/services/lookup.service';

export interface AppRole {
  pkid: number;
  roleId: string;
  roleName: string;
  permissionLevel: number;
  description: string | null;
  userCount: number;
  /** Populated only when a single role is fetched. */
  users: AppUserLookup[];
}

export interface AppRoleRequest {
  pkid: number;
  roleId: string;
  roleName: string;
  permissionLevel: number;
  description: string | null;
  userIds: string[];
}

export interface AppRoleQuery {
  keyword: string | null;
  permissionLevel: number | null;
}
