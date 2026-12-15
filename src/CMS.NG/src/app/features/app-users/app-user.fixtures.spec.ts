import { AppUser } from './app-user.model';

/** Test data shared by the AppUser specs. */
export const HELEN: AppUser = {
  pkid: 1,
  userId: 'helen',
  userName: 'Helen',
  isActive: true,
  passwordUpdatedTime: '2026-01-02T03:04:05',
  roleCount: 1,
  roles: [{ roleId: 'Admin', roleName: 'Administrator' }],
};

export const MILES: AppUser = {
  pkid: 2,
  userId: 'miles',
  userName: 'Miles',
  isActive: false,
  passwordUpdatedTime: null,
  roleCount: 0,
  roles: [],
};
