import { sql } from "drizzle-orm";
import { blob, check, foreignKey, index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import type { SectionKey } from "../auth/sections";

const now = () => new Date();

/** Marks the file as a Media Mind store (key "app" = "media-mind"). */
export const meta = sqliteTable("meta", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

/** App settings such as the USD rate. Values are JSON. */
export const setting = sqliteTable("setting", {
  key: text("key").primaryKey(),
  value: text("value", { mode: "json" }).$type<unknown>().notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(now),
});

/** Original uploaded files, kept so they can be downloaded again and travel in the backup. */
export const uploadFile = sqliteTable(
  "upload_file",
  {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  sha256: text("sha256").notNull(),
  bytes: blob("bytes", { mode: "buffer" }).notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(now),
  },
  (t) => [check("upload_file_size_positive", sql`${t.sizeBytes} > 0`)],
);

/** OOH site photos (Phase 4). Append-only like Upload History: a site's version lists the photo ids it shows. */
export const oohPhoto = sqliteTable(
  "ooh_photo",
  {
    id: text("id").primaryKey(),
    type: text("type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    bytes: blob("bytes", { mode: "buffer" }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(now),
  },
  (t) => [
    check("ooh_photo_id_format", sql`length(${t.id}) = 32 AND ${t.id} NOT GLOB '*[^0-9a-f]*'`),
    check("ooh_photo_type_valid", sql`${t.type} IN ('image/jpeg', 'image/png', 'image/webp')`),
    check("ooh_photo_size_valid", sql`${t.sizeBytes} > 0 AND ${t.sizeBytes} <= 4194304 AND ${t.sizeBytes} = length(${t.bytes})`),
  ],
);

/** Every published version of every dataset: the Upload History. Never updated, never deleted. */
export const datasetVersion = sqliteTable(
  "dataset_version",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    datasetKey: text("dataset_key").notNull(),
    kind: text("kind").notNull(),
    label: text("label").notNull(),
    source: text("source", { enum: ["upload", "manual"] }).notNull(),
    summary: text("summary", { mode: "json" }).$type<Record<string, unknown>>().notNull(),
    data: text("data", { mode: "json" }).$type<unknown>().notNull(),
    fileId: integer("file_id").references(() => uploadFile.id),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(now),
  },
  (t) => [
    index("dataset_version_key_idx").on(t.datasetKey, t.id),
    check("dataset_version_source_valid", sql`${t.source} IN ('upload', 'manual')`),
    check("dataset_version_key_length", sql`length(${t.datasetKey}) BETWEEN 1 AND 120`),
  ],
);

/** One row per dataset (e.g. "billing", "atl:Savlon Soap"): which version the pages show. */
export const dataset = sqliteTable(
  "dataset",
  {
  key: text("key").primaryKey(),
  kind: text("kind").notNull(),
  activeVersionId: integer("active_version_id").notNull().references(() => datasetVersion.id),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(now),
  },
  (t) => [check("dataset_key_length", sql`length(${t.key}) BETWEEN 1 AND 120`)],
);

/** Businesses the admin owns. The slug is made once from the first name and never changes. */
export const business = sqliteTable(
  "business",
  {
    slug: text("slug").primaryKey(),
    name: text("name").notNull(),
    hidden: integer("hidden", { mode: "boolean" }).notNull().default(false),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(now),
  },
  (t) => [
    check("business_slug_length", sql`length(${t.slug}) BETWEEN 1 AND 60`),
    check("business_name_length", sql`length(${t.name}) BETWEEN 1 AND 120`),
  ],
);

/** Brands, each under one business. Names are unique across businesses (see name_match). */
export const brand = sqliteTable(
  "brand",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    businessSlug: text("business_slug").notNull().references(() => business.slug),
    name: text("name").notNull(),
    hidden: integer("hidden", { mode: "boolean" }).notNull().default(false),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(now),
  },
  (t) => [check("brand_name_length", sql`length(${t.name}) BETWEEN 1 AND 120`)],
);

/** ATL categories (one per Excel tab title), each owned by a business. */
export const atlCategory = sqliteTable(
  "atl_category",
  {
    slug: text("slug").primaryKey(),
    name: text("name").notNull(),
    normName: text("norm_name").notNull().unique(),
    businessSlug: text("business_slug").notNull().references(() => business.slug),
    /** "Our brand" rows in the file: JSON array of names. */
    ownBrands: text("own_brands", { mode: "json" }).$type<string[]>().notNull(),
    hidden: integer("hidden", { mode: "boolean" }).notNull().default(false),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(now),
  },
  (t) => [
    check("atl_category_slug_length", sql`length(${t.slug}) BETWEEN 1 AND 60`),
    check("atl_category_name_length", sql`length(${t.name}) BETWEEN 1 AND 120`),
    check("atl_category_own_brands_array", sql`json_type(${t.ownBrands}) = 'array' AND json_array_length(${t.ownBrands}) BETWEEN 1 AND 50`),
  ],
);

/** Competitor brands under one ATL category (from its files). Hidden: off the page, numbers still count. Skipped: dropped. */
export const atlCompetitor = sqliteTable(
  "atl_competitor",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    atlSlug: text("atl_slug").notNull().references(() => atlCategory.slug),
    name: text("name").notNull(),
    normName: text("norm_name").notNull(),
    hidden: integer("hidden", { mode: "boolean" }).notNull().default(false),
    skippedAt: integer("skipped_at", { mode: "timestamp_ms" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(now),
  },
  (t) => [
    uniqueIndex("atl_competitor_slug_norm_uq").on(t.atlSlug, t.normName),
    /** Lets a spelling's (competitor_id, atl_slug) point at its competitor, so a spelling never crosses categories. */
    uniqueIndex("atl_competitor_id_slug_uq").on(t.id, t.atlSlug),
    check("atl_competitor_name_length", sql`length(${t.name}) BETWEEN 1 AND 120`),
    check("atl_competitor_norm_name_length", sql`length(${t.normName}) BETWEEN 1 AND 120`),
  ],
);

/** Every spelling that points at a competitor, per ATL category. The competitor's own name is one of them. */
export const atlCompetitorName = sqliteTable(
  "atl_competitor_name",
  {
    atlSlug: text("atl_slug").notNull(),
    normName: text("norm_name").notNull(),
    name: text("name").notNull(),
    competitorId: integer("competitor_id").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.atlSlug, t.normName] }),
    foreignKey({ columns: [t.competitorId, t.atlSlug], foreignColumns: [atlCompetitor.id, atlCompetitor.atlSlug] }),
    index("atl_competitor_name_competitor_idx").on(t.competitorId),
    check("atl_competitor_name_name_length", sql`length(${t.name}) BETWEEN 1 AND 120`),
    check("atl_competitor_name_norm_name_length", sql`length(${t.normName}) BETWEEN 1 AND 120`),
  ],
);

/** Every name that points at a business or a brand: own names, old names and "same as" names. Keyed by the normalised name; `name` keeps the spelling. */
export const nameMatch = sqliteTable(
  "name_match",
  {
    kind: text("kind", { enum: ["business", "brand"] }).notNull(),
    normName: text("norm_name").notNull(),
    name: text("name").notNull(),
    businessSlug: text("business_slug").references(() => business.slug),
    brandId: integer("brand_id").references(() => brand.id),
  },
  (t) => [
    primaryKey({ columns: [t.kind, t.normName] }),
    check(
      "name_match_target",
      sql`(${t.kind} = 'business' AND ${t.businessSlug} IS NOT NULL AND ${t.brandId} IS NULL) OR (${t.kind} = 'brand' AND ${t.brandId} IS NOT NULL AND ${t.businessSlug} IS NULL)`,
    ),
    check("name_match_norm_name_length", sql`length(${t.normName}) BETWEEN 1 AND 120`),
    check("name_match_name_length", sql`length(${t.name}) BETWEEN 1 AND 120`),
  ],
);

/** People the admin makes (per-person access). The id is the upper-case staff ID. Never holds the admin. */
export const staff = sqliteTable(
  "staff",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    /** "bcrypt:" + base64url, the same format as ADMIN_PASSWORD_HASH. */
    passwordHash: text("password_hash").notNull(),
    mustChange: integer("must_change", { mode: "boolean" }).notNull().default(true),
    role: text("role", { enum: ["editor", "viewer"] }).notNull(),
    active: integer("active", { mode: "boolean" }).notNull().default(true),
    sections: text("sections", { mode: "json" }).$type<SectionKey[]>().notNull(),
    /** null = all businesses. */
    businesses: text("businesses", { mode: "json" }).$type<string[] | null>(),
    /** null = all brands. Else, per business slug, the brand ids the person sees; a business missing here has all its
     *  brands. Needs `businesses` (the triggers in 0006 refuse it otherwise). */
    brands: text("brands", { mode: "json" }).$type<Record<string, number[]> | null>(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(now),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(now),
  },
  (t) => [
    check("staff_id_format", sql`length(${t.id}) BETWEEN 2 AND 40 AND ${t.id} NOT GLOB '*[^A-Z0-9._-]*'`),
    check("staff_name_length", sql`length(${t.name}) BETWEEN 1 AND 80`),
    check("staff_role_valid", sql`${t.role} IN ('editor', 'viewer')`),
  ],
);

/** Sessions for the admin (staffId null) and for people. Only the SHA-256 of the cookie token is stored. */
export const adminSession = sqliteTable("admin_session", {
  tokenHash: text("token_hash").primaryKey(),
  staffId: text("staff_id").references(() => staff.id),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(now),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
});

/** Wrong sign-in tries and the 10-minute lock. One row, key "admin". */
export const loginLock = sqliteTable(
  "login_lock",
  {
  key: text("key").primaryKey(),
  failedCount: integer("failed_count").notNull().default(0),
  lockedUntil: integer("locked_until", { mode: "timestamp_ms" }),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(now),
  },
  (t) => [check("login_lock_failed_count_nonneg", sql`${t.failedCount} >= 0`)],
);

/** Plan (/plan): one campaign of one brand. Dates are "YYYY-MM-DD". */
export const planCampaign = sqliteTable(
  "plan_campaign",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    brandId: integer("brand_id").notNull().references(() => brand.id),
    name: text("name").notNull(),
    startDate: text("start_date").notNull(),
    endDate: text("end_date").notNull(),
    status: text("status", { enum: ["planned", "live", "done"] }).notNull(),
    notes: text("notes"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(now),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(now),
  },
  (t) => [
    index("plan_campaign_dates_idx").on(t.startDate, t.endDate),
    check("plan_campaign_name_length", sql`length(${t.name}) BETWEEN 1 AND 120`),
    check("plan_campaign_status_valid", sql`${t.status} IN ('planned', 'live', 'done')`),
    check("plan_campaign_dates_valid", sql`date(${t.startDate}) IS ${t.startDate} AND date(${t.endDate}) IS ${t.endDate} AND ${t.endDate} >= ${t.startDate}`),
  ],
);

/** A campaign's planned cost per channel, whole taka. The channel codes are PLAN_CHANNELS in src/lib/plan.ts. */
export const planCampaignLine = sqliteTable(
  "plan_campaign_line",
  {
    campaignId: integer("campaign_id").notNull().references(() => planCampaign.id),
    channel: text("channel").notNull(),
    amount: integer("amount").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.campaignId, t.channel] }),
    check("plan_campaign_line_channel_valid", sql`${t.channel} IN ('TV', 'PRESS', 'RADIO', 'OOH', 'DIGITAL', 'META', 'YOUTUBE', 'TIKTOK')`),
    check("plan_campaign_line_amount_valid", sql`typeof(${t.amount}) = 'integer' AND ${t.amount} >= 0`),
  ],
);

/** A brand's budget for one month ("YYYY-MM"), whole taka, with the reason for its latest change. */
export const planBudget = sqliteTable(
  "plan_budget",
  {
    brandId: integer("brand_id").notNull().references(() => brand.id),
    month: text("month").notNull(),
    amount: integer("amount").notNull(),
    reason: text("reason").notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(now),
  },
  (t) => [
    primaryKey({ columns: [t.brandId, t.month] }),
    check("plan_budget_month_valid", sql`${t.month} GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]' AND substr(${t.month}, 6, 2) BETWEEN '01' AND '12'`),
    check("plan_budget_amount_valid", sql`typeof(${t.amount}) = 'integer' AND ${t.amount} >= 0`),
    check("plan_budget_reason_length", sql`length(${t.reason}) BETWEEN 1 AND 200`),
  ],
);

/** Every campaign and budget change. Append-only (triggers in the migration), like the Upload History. */
export const planChange = sqliteTable(
  "plan_change",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    entity: text("entity", { enum: ["campaign", "budget"] }).notNull(),
    /** The campaign id, or "<brand id>:<month>" for a budget. */
    entityKey: text("entity_key").notNull(),
    action: text("action", { enum: ["create", "update", "delete"] }).notNull(),
    before: text("before", { mode: "json" }).$type<unknown>(),
    after: text("after", { mode: "json" }).$type<unknown>(),
    reason: text("reason"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(now),
  },
  (t) => [
    check("plan_change_entity_valid", sql`${t.entity} IN ('campaign', 'budget')`),
    check("plan_change_action_valid", sql`${t.action} IN ('create', 'update', 'delete')`),
  ],
);
