import type { Brand } from "@/studios/address";
import type { Reward, Snapshot, Status } from "@/shop/model";
import type { Photo } from "./validation";
import { Locales } from "@/i18n/locales";
import { InferSelectModel, sql } from "drizzle-orm";
import {
  sqliteTable,
  text,
  integer,
  primaryKey,
  uniqueIndex,
  check,
  index,
} from "drizzle-orm/sqlite-core";
import { AdapterAccountType } from "next-auth/adapters";
import { Address, InvoiceAddress } from "./address";
import {
  OrderItemPayload,
  OrderPayload,
  ProductPayload,
  ShoppingCart,
} from "./validation";

const id = () =>
  text()
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());
const json = () => text({ mode: "json" });
const now = sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`;
const timestamps = () => ({
  created: text().notNull().default(now),
  updated: text()
    .notNull()
    .default(now)
    .$onUpdate(() => now),
});

const translatedColumn = () =>
  json().$type<Record<Locales, string>>().notNull().default({ en: "", sk: "" });

const roles = ["customer", "admin"] as const;
const productStatuses = ["active", "draft"] as const;
const orderStatuses = [
  "new",
  "processed",
  "prepared",
  "delivery",
  "delivered",
] as const;

export const users = sqliteTable(
  "user",
  {
    id: id(),
    name: text(),
    role: text({ enum: roles }).notNull().default("customer"),
    reduction: integer().notNull().default(0),
    galleryDiscount: integer().notNull().default(0),
    photographer: integer({ mode: "boolean" }).notNull().default(false),
    company: text(),
    companyId: text(),
    taxId: text(),
    vatId: text(),
    email: text().unique(),
    emailVerified: integer({ mode: "timestamp_ms" }),
    phone: text(),
    address: json().$type<Partial<Address>>(),
    cart: json().$type<ShoppingCart>(),
    image: text(),
    ...timestamps(),
  },
  (table) => [check("valid_role", sql`${table.role} in ('customer', 'admin')`)],
);

export const accounts = sqliteTable(
  "account",
  {
    userId: text()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: text().$type<AdapterAccountType>().notNull(),
    provider: text().notNull(),
    providerAccountId: text().notNull(),
    refresh_token: text(),
    access_token: text(),
    expires_at: integer(),
    token_type: text(),
    scope: text(),
    id_token: text(),
    session_state: text(),
    ...timestamps(),
  },
  (account) => ({
    compoundKey: primaryKey({
      columns: [account.provider, account.providerAccountId],
    }),
  }),
);

export const sessions = sqliteTable("session", {
  sessionToken: text().primaryKey(),
  userId: text()
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expires: integer({ mode: "timestamp_ms" }).notNull(),
  ...timestamps(),
});

export const verificationTokens = sqliteTable(
  "verificationToken",
  {
    identifier: text().notNull(),
    token: text().notNull(),
    expires: integer({ mode: "timestamp_ms" }).notNull(),
  },
  (verificationToken) => ({
    compositePk: primaryKey({
      columns: [verificationToken.identifier, verificationToken.token],
    }),
  }),
);

export const authenticators = sqliteTable(
  "authenticator",
  {
    credentialID: text().notNull().unique(),
    userId: text()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    providerAccountId: text().notNull(),
    credentialPublicKey: text().notNull(),
    counter: integer().notNull(),
    credentialDeviceType: text().notNull(),
    credentialBackedUp: integer({ mode: "boolean" }).notNull(),
    transports: text(),
    ...timestamps(),
  },
  (authenticator) => ({
    compositePK: primaryKey({
      columns: [authenticator.userId, authenticator.credentialID],
    }),
  }),
);

export const guestCarts = sqliteTable("guest-cart", {
  id: id(),
  content: json().$type<ShoppingCart>().notNull(),
  ...timestamps(),
});

export const products = sqliteTable(
  "product",
  {
    id: id(),

    slug: translatedColumn(),
    name: translatedColumn(),
    description: translatedColumn(),

    status: text({ enum: productStatuses }).notNull().default("draft"),

    image: text(),

    files: json().notNull().default({}).$type<ProductPayload["files"]>(),

    size: json().notNull().default({}).$type<ProductPayload["size"]>(),

    configuration: json()
      .notNull()
      .default([])
      .$type<ProductPayload["configuration"]>(),

    materials: json()
      .$type<ProductPayload["materials"]>()
      .notNull()
      .default([]),
    pricing: json().notNull().default({}).$type<ProductPayload["pricing"]>(),

    ...timestamps(),
  },
  (table) => [
    check("valid_product_status", sql`${table.status} in ('draft', 'active')`),
    index("product_status_created").on(table.status, table.created),
  ],
);

export const orders = sqliteTable(
  "order",
  {
    id: id(),

    status: text({ enum: orderStatuses }).notNull().default("new"),
    reference: text().unique(),
    owner: text(),
    revision: integer().notNull().default(0),
    total: integer().notNull().default(0),
    snapshot: json()
      .$type<Snapshot>()
      .notNull()
      .default(sql`'{}'`),
    paid: integer({ mode: "boolean" }).notNull().default(false),

    items: json().notNull().default([]).$type<OrderItemPayload[]>(),
    itemsSummary: text(),

    userId: text().references(() => users.id, { onDelete: "set null" }),
    email: text().notNull(),
    phone: text(),

    deliveryAddress: json().notNull().default({}).$type<Address>(),
    invoiceAddress: json().notNull().default({}).$type<InvoiceAddress>(),

    delivery: json().notNull().default({}).$type<OrderPayload["delivery"]>(),

    sum: json().notNull().default({}).$type<OrderPayload["sum"]>(),

    ...timestamps(),
  },
  (table) => [
    check(
      "valid_order_status",
      sql`${table.status} in ('new','processed','prepared','delivery','delivered')`,
    ),
    index("customer_history").on(table.email, table.created),
    index("order_queue").on(table.status, table.created),
    index("orders_by_user").on(table.userId),
  ],
);

export type User = InferSelectModel<typeof users>;
export type Product = InferSelectModel<typeof products>;
export type Order = InferSelectModel<typeof orders>;

// One professional owns a stable public address, independently of any gallery.
export const studios = sqliteTable("studio", {
  id: id(),
  owner: text()
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: "cascade" }),
  slug: text().notNull().unique(),
  name: text().notNull(),
  accent: text().$type<Brand["accent"]>().notNull(),
  logo: text(),
  ...timestamps(),
});

export const galleries = sqliteTable("gallery", {
  studioId: text().references(() => studios.id, { onDelete: "cascade" }),
  shared: integer({ mode: "boolean" }).notNull().default(true),
  coverId: text(),
  id: id(),
  author: text()
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  title: text().notNull(),
  token: text().notNull().unique(),
  photos: json().$type<Photo[]>().notNull().default([]),
  revision: integer().notNull().default(0),
  ...timestamps(),
});
export const feedback = sqliteTable(
  "feedback",
  {
    orderId: text()
      .primaryKey()
      .references(() => orders.id),
    email: text().notNull(),
    message: text().notNull(),
    rating: integer().notNull(),
    percent: integer().notNull(),
    redeemedBy: text().references(() => orders.id),
    ...timestamps(),
  },
  (t) => [index("rewards").on(t.email, t.redeemedBy)],
);
export const settings = sqliteTable("settings", {
  id: integer().primaryKey(),
  reward: json().$type<Reward>().notNull(),
});
export const messages = sqliteTable(
  "outbox",
  {
    id: id(),
    orderId: text()
      .notNull()
      .references(() => orders.id),
    staff: integer({ mode: "boolean" }).notNull(),
    status: text().$type<Status>().notNull(),
    note: text(),
    sent: integer({ mode: "boolean" }).notNull().default(false),
    revision: integer().notNull(),
    noteOnly: integer({ mode: "boolean" }).notNull().default(false),
    ...timestamps(),
  },
  (t) => [uniqueIndex("notification").on(t.orderId, t.revision, t.staff)],
);
