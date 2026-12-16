https://github.com/kenny0519chen/cms-1215/issues/1

## Problem Statement

The CMS sidebar is hard-coded in the frontend. The only distinction it makes is "Admin or not". Changing a label, an icon, the order or the grouping, or deciding that a particular AppRole should see a particular page in its menu, requires a code change and a release.

## Solution

The menu is stored in the database and the sidebar is rendered from what the signed-in user is allowed to see, based on the roles in their token. Two new Admin pages manage it:

- **Menu editor** (選單管理 Menu): maintain the two-level menu tree of groups and items, with 繁中 and English labels, route, icon and order.
- **Menu authorization** (選單授權 Menu Permission): choose which menu items each AppRole can see.

Menu authorization controls **what is displayed only**. It is not a security mechanism: API authorization and route guards stay as they are.

## User Stories

### Sidebar

1. As a signed-in user, I want the sidebar to show only the menu items I am allowed to see, so that I am not distracted by pages that are not mine.
2. As a signed-in user, I want items grouped under their menu groups with an icon and a "繁中 English" label, so that the menu reads as it does today.
3. As a signed-in user, I want groups and items in the configured order, so that the menu is predictable.
4. As a signed-in user with several AppRoles, I want to see the union of what those roles grant, so that no role takes another's access away.
5. As a signed-in user with no AppRole, I want to see the items marked as visible to all signed-in users, so that I can still reach the common pages.
6. As a signed-in user, I want a group with no visible item to be hidden, so that I never see an empty group.
7. As a signed-in user, I want to keep collapsing the sidebar and opening or closing groups as before, so that my way of working does not change.
8. As an Admin, I want to see every menu item without being granted anything, so that I cannot lock myself out.
9. As a signed-in user, I want the usual error notification and an empty sidebar if the menu cannot be loaded, so that I know something failed.
10. As a signed-in user, I want My Profile to stay in the top bar, so that it is always reachable regardless of menu authorization.

### Menu editor

11. As an Admin, I want to see the whole menu tree, including empty groups, so that I can manage all of it.
12. As an Admin, I want to add a menu group with a 繁中 label, an English label and an icon, so that I can organise items.
13. As an Admin, I want to edit a group's labels and icon, so that I can rename or restyle it without a release.
14. As an Admin, I want to delete an empty group, so that I can remove clutter.
15. As an Admin, I want to be told that a group with items cannot be deleted, so that items are not lost by accident.
16. As an Admin, I want to add a menu item with both labels, a route, an icon and a parent group, so that a page appears in the menu.
17. As an Admin, I want both labels to be required, so that no entry is half translated.
18. As an Admin, I want to pick the route from a list of the app's existing pages, so that I cannot create a broken link.
19. As an Admin, I want to be told when a route is already used by another item, so that the menu has no duplicates.
20. As an Admin, I want to pick an icon from a curated PrimeIcons list with a preview, so that I do not have to remember class names.
21. As an Admin, I want to mark an item as visible to all signed-in users, so that I do not have to grant it role by role.
22. As an Admin, I want to move an item to another group, so that I can reorganise the menu; it goes to the end of the new group.
23. As an Admin, I want to move a group or an item up or down among its siblings, so that I control the order.
24. As an Admin, I want new groups and items to be placed last, so that adding one does not disturb the existing order.
25. As an Admin, I want to delete an item and have its role grants removed with it, so that nothing is left dangling.
26. As an Admin, I want the menu editor item to be impossible to delete or re-route, so that I cannot lose the way back to the editor.
27. As an Admin, I want to still be able to change that item's labels, icon, order and group, so that the protection is no stricter than needed.
28. As an Admin, I want to see who last changed a group or item and open its audit trail, so that changes are traceable.
29. As an Admin, I want the sidebar to reload right after I save, so that I see the result immediately.

### Menu authorization

30. As an Admin, I want to pick an AppRole and see the menu tree with that role's items ticked, so that I can review what it sees.
31. As an Admin, I want to tick or untick items and save them for that role in one action, so that the change is applied as a whole.
32. As an Admin, I want ticking a group to tick every grantable item currently in it, so that I can grant a section quickly. Items added later are not granted automatically.
33. As an Admin, I want items visible to all signed-in users shown as ticked and read-only, so that I understand why the role sees them.
34. As an Admin, I want the Admin role shown with everything ticked and read-only, so that it is clear Admin always sees everything.
35. As an Admin, I want items for Admin-only pages to be impossible to grant to other roles, so that nobody gets a menu entry that leads to a refusal.
36. As an Admin, I want Admin-only pages to be impossible to mark as visible to all signed-in users, for the same reason.
37. As an Admin, I want my own sidebar to reload after I save, so that changes affecting me show at once.
38. As a user whose role grants changed, I want to see the new menu after reloading the page, so that I do not have to sign in again.
39. As an Admin, I want to delete an AppRole that has menu grants but no users, and have the grants removed with it, so that grants do not block role maintenance.

### Access and rollout

40. As an Admin, I want only Admins to use the menu editor and menu authorization pages and their APIs, so that other users cannot change the menu.
41. As a current user, I want the menu to look the same right after rollout, so that nothing disappears on me.
42. As the person deploying, I want one schema script that creates the tables and seeds the current menu, so that I can run it by hand against the database.

## Implementation Decisions

### Data model

Three new tables, delivered as a new schema script in the database folder, run by hand:

- **MenuGroup**: identity `pkid` (primary key), Chinese label, English label, icon, sort order.
- **MenuItem**: identity `pkid` (primary key), owning MenuGroup, Chinese label, English label, route (unique), icon, sort order, "visible to all signed-in users" flag.
- **MenuItemRole**: identity `pkid`, MenuItem, RoleId (references AppRole by `RoleId`); primary key on (MenuItem, RoleId). Same shape as AppUserRole.

Two separate tables for groups and items make the two-level limit structural.

The script seeds the three current groups, the seven current items and the two new pages. The four items outside the Admin group are marked visible to all signed-in users. The two new pages go in the Admin group.

### Menu resolution

- A new API returns the signed-in user's menu as groups containing items, both ordered. Any signed-in user may call it.
- Roles come from the JWT, not from the database. A change to a user's role assignment takes effect at the next sign-in; a change to menu grants takes effect on reload.
- Visible items are: everything for Admin; otherwise the items flagged visible to all, plus the union of the items granted to any of the user's roles. There are no deny rules.
- Groups with no visible item are omitted.

### Management API

- Admin-only operations to read the whole tree, and to create, update, delete and reorder groups and items.
- Admin-only operations to read a role's granted items and to replace them as a whole.
- Deleting a group that has items, or using a route twice, returns 409 with a Chinese `detail`, by mapping the constraint violation rather than pre-checking.
- The menu editor item, identified by its route, cannot be deleted and its route cannot be changed; the server enforces this.
- Deleting a MenuItem removes its grants, and deleting an AppRole removes its menu grants, each in the same transaction as the delete. A role that still has users keeps returning 409.

### Frontend

- The sidebar is built from the menu API. The hard-coded navigation is removed and there is no fallback menu. The sidebar reloads after a save in either new page.
- The frontend keeps the list of existing pages (route and whether it is Admin-only). The route picker uses it, and the "Admin-only pages cannot be granted or made visible to all" rule is enforced **in the UI only**.
- Both new pages have Admin-only route guards and UI text in Traditional Chinese.
- The authorization page works on one role at a time with a checkable tree.
- Reordering uses up/down buttons; changing an item's group is done in its edit form.

### Audit

- Insert, update and delete of MenuGroup and MenuItem write RowAudit rows on the change's connection and transaction, and their edit forms show the row audit badge.
- A change to grants only writes no audit row, following the existing convention for n-n links.

## Testing Decisions

Good tests here assert external behaviour (responses, stored effects visible through the API, rendered page), not how repositories or components are built. Two existing seams are used; no new ones.

1. **HTTP API** (primary): the real API against a throwaway database, with a new fixture that loads the menu schema script, so the seed is tested too. Covers menu content per role set, group and item maintenance, ordering, deletion and protection rules, saving role grants, grant removal on item and role deletion, 401/403 on Admin-only operations, and RowAudit rows. Prior art: the existing API test classes and their fixtures. No separate repository-level tests.
2. **Rendered Angular components with only HTTP mocked**: sidebar, menu editor and menu authorization pages, including the UI-only Admin-only-page rule. Prior art: the existing app shell spec, whose assertions about the hard-coded menu become driven by a mocked menu response.

## Out of Scope

- Using menu authorization for API authorization or route guards.
- Menus deeper than two levels.
- External links or free-text routes.
- A language switcher.
- Deny rules.
- A disabled/hidden flag on groups or items.
- Drag-and-drop ordering.
- Auditing grant-only changes.
- Changing the default landing page after sign-in.
- Putting My Profile in the menu.
- Any use of AppRole `PermissionLevel`.

## Further Notes

- Because the menu is display only, a user who knows the URL can still open a non-Admin page that is not in their menu. This is accepted.
- The schema script must never be run by tests or manual checks against the real `CMS` database; strip its `USE` statement when loading a scratch database.
