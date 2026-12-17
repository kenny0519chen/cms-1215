import { AppRole } from './app-role.model';

/** Test data shared by the AppRole specs. */
export const ADMIN: AppRole = {
  pkid: 1,
  roleId: 'Admin',
  roleName: 'Administrator',
  permissionLevel: 1,
  description: '系統管理員',
  userCount: 1,
  users: [{ userId: 'helen', userName: 'Helen' }],
};

export const USER: AppRole = {
  pkid: 2,
  roleId: 'User',
  roleName: 'General',
  permissionLevel: 100,
  description: null,
  userCount: 0,
  users: [],
};
