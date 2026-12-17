USE [CMS]
GO
/* Dynamic sidebar menu. Run once, by hand, on a database that already has AppRole (auth.sql). */
SET ANSI_NULLS ON
GO
SET QUOTED_IDENTIFIER ON
GO
CREATE TABLE [dbo].[MenuGroup](
	[pkid] [int] IDENTITY(1,1) NOT NULL,
	[LabelZh] [nvarchar](50) NOT NULL,
	[LabelEn] [nvarchar](50) NOT NULL,
	[Icon] [varchar](50) NOT NULL,
	[SortOrder] [int] NOT NULL,
 CONSTRAINT [PK_MenuGroup] PRIMARY KEY CLUSTERED ([pkid] ASC)
)
GO
CREATE TABLE [dbo].[MenuItem](
	[pkid] [int] IDENTITY(1,1) NOT NULL,
	[MenuGroupId] [int] NOT NULL,
	[LabelZh] [nvarchar](50) NOT NULL,
	[LabelEn] [nvarchar](50) NOT NULL,
	[Route] [varchar](200) NOT NULL,
	[Icon] [varchar](50) NOT NULL,
	[SortOrder] [int] NOT NULL,
	[IsPublic] [bit] NOT NULL CONSTRAINT [DF_MenuItem_IsPublic] DEFAULT ((0)),
 CONSTRAINT [PK_MenuItem] PRIMARY KEY CLUSTERED ([pkid] ASC),
 CONSTRAINT [UQ_MenuItem_Route] UNIQUE ([Route]),
 CONSTRAINT [FK_MenuItem_MenuGroup] FOREIGN KEY ([MenuGroupId]) REFERENCES [dbo].[MenuGroup] ([pkid])
)
GO
CREATE TABLE [dbo].[MenuItemRole](
	[pkid] [int] IDENTITY(1,1) NOT NULL,
	[MenuItemId] [int] NOT NULL,
	[RoleId] [nvarchar](200) NOT NULL,
 CONSTRAINT [PK_MenuItemRole] PRIMARY KEY CLUSTERED ([MenuItemId] ASC, [RoleId] ASC),
 CONSTRAINT [FK_MenuItemRole_MenuItem] FOREIGN KEY ([MenuItemId]) REFERENCES [dbo].[MenuItem] ([pkid]),
 CONSTRAINT [FK_MenuItemRole_AppRole] FOREIGN KEY ([RoleId]) REFERENCES [dbo].[AppRole] ([RoleId])
)
GO
/* Seed: the menu that used to be hard-coded in the frontend. IsPublic = visible to every signed-in user. */
DECLARE @admin int, @course int, @home int, @report int;

INSERT INTO MenuGroup (LabelZh, LabelEn, Icon, SortOrder) VALUES (N'系統管理', N'Admin', 'pi pi-shield', 1);
SET @admin = SCOPE_IDENTITY();
INSERT INTO MenuGroup (LabelZh, LabelEn, Icon, SortOrder) VALUES (N'課程管理', N'Course', 'pi pi-book', 2);
SET @course = SCOPE_IDENTITY();
INSERT INTO MenuGroup (LabelZh, LabelEn, Icon, SortOrder) VALUES (N'首頁', N'Home', 'pi pi-home', 3);
SET @home = SCOPE_IDENTITY();
INSERT INTO MenuGroup (LabelZh, LabelEn, Icon, SortOrder) VALUES (N'報表', N'Report', 'pi pi-chart-bar', 4);
SET @report = SCOPE_IDENTITY();

INSERT INTO MenuItem (MenuGroupId, LabelZh, LabelEn, Route, Icon, SortOrder, IsPublic) VALUES
	(@admin, N'角色', N'AppRole', '/app-roles', 'pi pi-id-card', 1, 0),
	(@admin, N'使用者', N'AppUser', '/app-users', 'pi pi-users', 2, 0),
	(@admin, N'發布狀態', N'PublishStatus', '/publish-statuses', 'pi pi-flag', 3, 0),
	(@admin, N'選單管理', N'Menu', '/menus', 'pi pi-bars', 4, 0),
	(@course, N'合作廠商', N'Partner', '/partners', 'pi pi-building', 1, 1),
	(@course, N'課程群組', N'Course Group', '/course-groups', 'pi pi-sitemap', 2, 1),
	(@course, N'課程', N'Course', '/courses', 'pi pi-graduation-cap', 3, 1),
	(@home, N'上稿作業', N'FeaturedPromoItem', '/featured-promo-items', 'pi pi-megaphone', 1, 1),
	(@admin, N'選單授權', N'Menu Permission', '/menu-permissions', 'pi pi-lock', 5, 0),
	(@report, N'Token 用量', N'Token Usage', '/token-usage', 'pi pi-chart-line', 1, 1);
GO
