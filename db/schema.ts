import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const pastes = sqliteTable("pastes", {
  id: text("id").primaryKey(),
  title: text("title").notNull().default(""),
  content: text("content").notNull(),
  language: text("language").notNull().default("plaintext"),
  visibility: text("visibility").notNull().default("public"),
  createdAt: text("created_at").notNull(),
  expiresAt: text("expires_at"),
  deleteTokenHash: text("delete_token_hash").notNull(),
  ipHash: text("ip_hash").notNull(),
  viewCount: integer("view_count").notNull().default(0),
});

export const pasteRateLimits = sqliteTable("paste_rate_limits", {
  ipHash: text("ip_hash").primaryKey(),
  windowStart: integer("window_start").notNull(),
  requestCount: integer("request_count").notNull(),
});
