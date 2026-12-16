export interface MenuItem {
  pkid: number;
  menuGroupId: number;
  labelZh: string;
  labelEn: string;
  route: string;
  icon: string;
  /** Visible to every signed-in user, with or without a grant. */
  isPublic: boolean;
}

/** A sidebar group as GET /api/menu returns it, already filtered to what the user may see and in order. */
export interface MenuGroup {
  pkid: number;
  labelZh: string;
  labelEn: string;
  icon: string;
  items: MenuItem[];
}
