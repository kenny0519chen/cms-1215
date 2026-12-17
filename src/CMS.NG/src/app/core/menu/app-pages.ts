export interface AppPage {
  route: string;
  /** "繁中 English". */
  name: string;
  /** Its route has `adminGuard`, so it may neither be granted to another role nor be visible to all. */
  adminOnly: boolean;
}

/** The pages a menu item can point at. Add every new page of `app.routes.ts` here. */
export const APP_PAGES: AppPage[] = [
  { route: '/app-roles', name: '角色 AppRole', adminOnly: true },
  { route: '/app-users', name: '使用者 AppUser', adminOnly: true },
  { route: '/publish-statuses', name: '發布狀態 PublishStatus', adminOnly: true },
  { route: '/menus', name: '選單管理 Menu', adminOnly: true },
  { route: '/menu-permissions', name: '選單授權 Menu Permission', adminOnly: true },
  { route: '/partners', name: '合作廠商 Partner', adminOnly: false },
  { route: '/course-groups', name: '課程群組 Course Group', adminOnly: false },
  { route: '/courses', name: '課程 Course', adminOnly: false },
  { route: '/featured-promo-items', name: '上稿作業 FeaturedPromoItem', adminOnly: false },
  { route: '/token-usage', name: 'Token 用量 Token Usage', adminOnly: false },
];

export function isAdminOnlyPage(route: string): boolean {
  return APP_PAGES.some((page) => page.route === route && page.adminOnly);
}
