USE [CMS]
GO
/* Claude Code token usage. Safe to run again, on a database that already has AppUser (auth.sql);
   the menu item is added only where the menu tables (menu.sql) exist. */
SET ANSI_NULLS ON
GO
SET QUOTED_IDENTIFIER ON
GO
IF OBJECT_ID(N'dbo.ApiKey') IS NULL
CREATE TABLE [dbo].[ApiKey](
	[pkid] [int] IDENTITY(1,1) NOT NULL,
	[UserId] [nvarchar](200) NOT NULL,
	[KeyName] [nvarchar](50) NOT NULL,
	[KeyHash] [char](64) NOT NULL,
	[CreatedTime] [datetime] NOT NULL,
	[LastUsedTime] [datetime] NULL,
	[RevokedTime] [datetime] NULL,
 CONSTRAINT [PK_ApiKey] PRIMARY KEY CLUSTERED ([pkid] ASC),
 CONSTRAINT [UQ_ApiKey_KeyHash] UNIQUE ([KeyHash])
)
GO
IF OBJECT_ID(N'dbo.TokenUsageSession') IS NULL
CREATE TABLE [dbo].[TokenUsageSession](
	[pkid] [int] IDENTITY(1,1) NOT NULL,
	[SessionId] [nvarchar](100) NOT NULL,
	[UsageDate] [date] NOT NULL,
	[Model] [nvarchar](100) NOT NULL,
	[UserId] [nvarchar](200) NOT NULL,
	[Project] [nvarchar](200) NOT NULL,
	[InputTokens] [bigint] NOT NULL,
	[CacheWrite5mTokens] [bigint] NOT NULL,
	[CacheWrite1hTokens] [bigint] NOT NULL,
	[CacheReadTokens] [bigint] NOT NULL,
	[OutputTokens] [bigint] NOT NULL,
	[ClientVersion] [nvarchar](20) NOT NULL,
	[ReceivedTime] [datetime] NOT NULL,
 CONSTRAINT [PK_TokenUsageSession] PRIMARY KEY CLUSTERED ([pkid] ASC),
 CONSTRAINT [UQ_TokenUsageSession] UNIQUE ([SessionId], [UsageDate], [Model]),
 INDEX [IX_TokenUsageSession_Daily] NONCLUSTERED ([UserId], [UsageDate], [Project], [Model])
)
GO
IF OBJECT_ID(N'dbo.TokenUsageDaily') IS NULL
CREATE TABLE [dbo].[TokenUsageDaily](
	[pkid] [int] IDENTITY(1,1) NOT NULL,
	[UserId] [nvarchar](200) NOT NULL,
	[UsageDate] [date] NOT NULL,
	[Project] [nvarchar](200) NOT NULL,
	[Model] [nvarchar](100) NOT NULL,
	[InputTokens] [bigint] NOT NULL,
	[CacheWrite5mTokens] [bigint] NOT NULL,
	[CacheWrite1hTokens] [bigint] NOT NULL,
	[CacheReadTokens] [bigint] NOT NULL,
	[OutputTokens] [bigint] NOT NULL,
	[UpdatedTime] [datetime] NOT NULL,
 CONSTRAINT [PK_TokenUsageDaily] PRIMARY KEY CLUSTERED ([pkid] ASC),
 CONSTRAINT [UQ_TokenUsageDaily] UNIQUE ([UserId], [UsageDate], [Project], [Model])
)
GO
/* USD per million tokens. A price applies from EffectiveDate until a later row for the same model.
   Maintained by SQL; a change shows in the report at once. */
IF OBJECT_ID(N'dbo.ModelPrice') IS NULL
CREATE TABLE [dbo].[ModelPrice](
	[pkid] [int] IDENTITY(1,1) NOT NULL,
	[Model] [nvarchar](100) NOT NULL,
	[EffectiveDate] [date] NOT NULL,
	[InputPrice] [decimal](10, 4) NOT NULL,
	[CacheWrite5mPrice] [decimal](10, 4) NOT NULL,
	[CacheWrite1hPrice] [decimal](10, 4) NOT NULL,
	[CacheReadPrice] [decimal](10, 4) NOT NULL,
	[OutputPrice] [decimal](10, 4) NOT NULL,
 CONSTRAINT [PK_ModelPrice] PRIMARY KEY CLUSTERED ([pkid] ASC),
 CONSTRAINT [UQ_ModelPrice] UNIQUE ([Model], [EffectiveDate])
)
GO
/* Seed: list prices from https://platform.claude.com/docs/en/about-claude/pricing, read 2026-12-17.
   Haiku 5.5 costs more above a 100K-token prompt; only the lower tier can be stored, so long prompts are underestimated. */
INSERT INTO ModelPrice (Model, EffectiveDate, InputPrice, CacheWrite5mPrice, CacheWrite1hPrice, CacheReadPrice, OutputPrice)
SELECT s.Model, '2025-01-01', s.i, s.w5, s.w1, s.r, s.o
FROM (VALUES
	(N'claude-fable-5-2', 8, 10, 16, 0.2, 40),
	(N'claude-opus-5-5', 4, 5, 8, 0.2, 20),
	(N'claude-opus-5', 5, 6.25, 10, 0.5, 25),
	(N'claude-opus-4-8', 5, 6.25, 10, 0.5, 25),
	(N'claude-opus-4-7', 5, 6.25, 10, 0.5, 25),
	(N'claude-opus-4-6', 5, 6.25, 10, 0.5, 25),
	(N'claude-sonnet-5-5', 2, 2.5, 4, 0.1, 10),
	(N'claude-sonnet-5', 2, 2.5, 4, 0.2, 10),
	(N'claude-sonnet-4-6', 3, 3.75, 6, 0.3, 15),
	(N'claude-haiku-5-5', 0.1, 0.125, 0.2, 0.01, 0.5),
	(N'claude-haiku-4-5', 1, 1.25, 2, 0.1, 5),
	(N'claude-haiku-4-5-20251001', 1, 1.25, 2, 0.1, 5)
) AS s(Model, i, w5, w1, r, o)
WHERE NOT EXISTS (SELECT 1 FROM ModelPrice p WHERE p.Model = s.Model)
GO
IF OBJECT_ID(N'dbo.MenuItem') IS NOT NULL AND NOT EXISTS (SELECT 1 FROM MenuItem WHERE Route = '/token-usage')
BEGIN
	DECLARE @group int = (SELECT TOP 1 pkid FROM MenuGroup WHERE LabelEn = N'Report');
	IF @group IS NULL
	BEGIN
		INSERT INTO MenuGroup (LabelZh, LabelEn, Icon, SortOrder) VALUES (N'報表', N'Report', 'pi pi-chart-bar', 4);
		SET @group = SCOPE_IDENTITY();
	END
	INSERT INTO MenuItem (MenuGroupId, LabelZh, LabelEn, Route, Icon, SortOrder, IsPublic)
		VALUES (@group, N'Token 用量', N'Token Usage', '/token-usage', 'pi pi-chart-line', 1, 1);
END
GO
