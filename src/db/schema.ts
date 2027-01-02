import { fonts } from "../studios/fonts.ts";
import type { AccountRole } from "@/lib/acl";
import { sequence } from "../shop/sequence.ts";
import type { Reply, RequestItem } from "@/shop/corrections/compare";
import type { MaterialRule, MaterialRecord } from "@/shop/materials";
import type { ShopDetails } from "@/lib/shop-details";
import type { Snapshot } from "@/shop/model";
import type { Locales } from "@/i18n/locales";
import { type InferSelectModel, sql } from "drizzle-orm";
import {
  type AnySQLiteColumn,
  sqliteTable,
  text,
  integer,
  real,
  primaryKey,
  uniqueIndex,
  check,
  index,
} from "drizzle-orm/sqlite-core";
import type { AdapterAccountType } from "next-auth/adapters";
import type { Address, InvoiceAddress } from "./address";
import type {
  OrderItemFilePayload,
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

const legacyRoles = ["customer", "admin"] as const;
const productStatuses = ["active", "draft"] as const;
export const users = sqliteTable(
  "user",
  {
    id: id(),
    name: text(),
    roles: json().$type<AccountRole[]>(),
    // Pre-0025 storage only. Authorization uses roles exclusively.
    role: text({ enum: legacyRoles }).notNull().default("customer"),
    company: text(),
    companyId: text(),
    taxId: text(),
    vatId: text(),
    email: text().unique(),
    emailVerified: integer({ mode: "timestamp_ms" }),
    phone: text(),
    address: json().$type<Partial<Address>>(),
    // The language of someone's reminders and offers, see shop/consent.ts.
    reminderLocale: text(),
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
  signedInAt: integer(),
  mfaAt: integer(),
  mfaMethod: text(),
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

    materialRules: json().$type<MaterialRule[]>(),
    /** Order in the shop. Products without one come first. */
    position: integer(),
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

    status: text({ enum: sequence }).notNull().default("new"),
    paid: integer({ mode: "boolean" }).notNull().default(false),

    items: json().notNull().default([]).$type<OrderItemPayload[]>(),
    itemsSummary: text(),
    reference: text().unique(),
    cancelledAt: integer(),
    photoExpires: integer(),
    photoHold: integer({ mode: "boolean" }).notNull().default(false),
    checkoutKey: text().unique(),
    owner: text(),
    total: integer(),
    materialEstimates: json().$type<MaterialRecord[]>(),
    materialActuals: json().$type<MaterialRecord[]>(),
    snapshot: json().$type<Snapshot>(),
    revision: integer().notNull().default(0),
    settledBy: text(),
    settledAt: text(),
    settledCents: integer(),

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
    index("orders_by_created").on(table.created, table.id),
    index("orders_by_user").on(table.userId),
    index("orders_by_email").on(table.email, table.created),
    index("orders_by_phone").on(
      sql`replace(replace(replace(replace(replace(replace(replace(phone,' ',''),'+',''),'-',''),'.',''),'/',''),'(',''),')','')`,
      table.created,
    ),
    index("orders_by_status").on(table.status, table.created, table.id),
  ],
);

export type User = InferSelectModel<typeof users>;
export type Product = InferSelectModel<typeof products>;
export type Order = InferSelectModel<typeof orders>;

const deliveryFields = () => ({
  tag: text().unique(),
  providerId: text(),
  payload: text(),
  lease: text(),
  tried: text(),
  sent: text(),
});

export const supportThreads = sqliteTable(
  "supportThread",
  {
    id: id(),
    mailbox: text().notNull(),
    contact: text().notNull(),
    subject: text().notNull(),
    address: text().notNull().unique(),
  },
  (table) => [index("support_contact").on(table.contact)],
);

export const supportMessages = sqliteTable(
  "supportMessage",
  {
    id: id(),
    threadId: text().references(() => supportThreads.id),
    messageId: text(),
    body: text(),
    created: text().notNull().default(now),
    reviewed: text(),
  },
  (table) => [
    index("support_thread").on(table.threadId, table.created),
    index("support_recent").on(table.created),
    index("support_pending")
      .on(table.created)
      .where(sql`${table.reviewed} is null`),
    check(
      "support_body",
      sql`(${table.threadId} is null and ${table.body} is null and ${table.messageId} is null) or (${table.threadId} is not null and ${table.body} is not null and length(${table.body}) between 1 and 4000)`,
    ),
  ],
);

export const directMail = sqliteTable(
  "directMail",
  {
    id: id(),
    recipient: text().notNull(),
    replyId: text().references(() => supportMessages.id),
    subject: text().notNull(),
    locale: text({ enum: ["en", "sk"] }).notNull(),
    note: text().notNull(),
    created: text().notNull().default(now),
    ...deliveryFields(),
  },
  (table) => [
    index("direct_reply").on(table.replyId),
    index("mail_recipient").on(table.recipient, table.created),
    index("direct_mail_sent").on(table.sent, table.id),
  ],
);

export const outbox = sqliteTable(
  "outbox",
  {
    id: id(),
    orderId: text()
      .notNull()
      .references(() => orders.id),
    staff: integer({ mode: "boolean" }).notNull(),
    revision: integer().notNull(),
    status: text({ enum: sequence }).notNull(),
    note: text(),
    created: text(),
    subject: text(),
    locale: text({ enum: ["en", "sk"] }),
    ...deliveryFields(),
  },
  (table) => [
    index("order_mail_sent")
      .on(table.sent, table.id)
      .where(sql`${table.staff}=0 and ${table.sent} is not null`),
    index("pending_mail")
      .on(table.created, table.orderId)
      .where(sql`${table.sent} is null`),
    index("mail_queue").on(
      table.orderId,
      table.staff,
      table.sent,
      table.revision,
    ),
  ],
);

export const replyAddresses = sqliteTable("orderReplyAddress", {
  orderId: text()
    .primaryKey()
    .references(() => orders.id),
  address: text().notNull().unique(),
});

export const orderReplies = sqliteTable(
  "orderReply",
  {
    id: id(),
    orderId: text().references(() => orders.id),
    body: text(),
    created: text().notNull().default(now),
    reviewed: text(),
  },
  (table) => [
    index("order_reply_history").on(table.orderId, table.created),
    index("order_reply_pending")
      .on(table.created)
      .where(sql`${table.reviewed} is null`),
    check(
      "order_reply_body",
      sql`${table.body} is null or (${table.orderId} is not null and length(${table.body}) between 1 and 2000)`,
    ),
  ],
);

export const customerPrices = sqliteTable(
  "customerPrice",
  {
    userId: text()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    productId: text()
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    percent: integer().notNull(),
    revision: text().notNull(),
    changedBy: text().notNull(),
    changedAt: text().notNull().default(now),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.productId] }),
    check(
      "customer_percentage",
      sql`typeof(${table.percent})='integer' AND ${table.percent} BETWEEN 1 AND 99`,
    ),
  ],
);

export const feedback = sqliteTable(
  "feedback",
  {
    orderId: text()
      .primaryKey()
      .references(() => orders.id),
    response: text().notNull(),
    created: text().notNull().default(now),
    userId: text().references(() => users.id, { onDelete: "set null" }),
    percent: integer(),
    redeemedBy: text().references(() => orders.id),
  },
  (table) => [
    index("available_rewards").on(
      table.userId,
      table.redeemedBy,
      table.percent,
    ),
    uniqueIndex("reward_redemption").on(table.redeemedBy),
  ],
);

export const feedbackPublication = sqliteTable(
  "feedbackPublication",
  {
    orderId: text()
      .primaryKey()
      .references(() => feedback.orderId),
    locale: text({ enum: ["sk", "en"] }).notNull(),
    permissionVersion: text().notNull(),
    consentedAt: text().notNull().default(now),
    withdrawnAt: text(),
    excerpt: text(),
    publishedAt: text(),
    publishedBy: text(),
    hiddenAt: text(),
    hiddenBy: text(),
    revision: integer().notNull().default(0),
  },
  (table) => [
    index("visible_feedback")
      .on(table.locale, table.publishedAt)
      .where(
        sql`${table.publishedAt} IS NOT NULL AND ${table.withdrawnAt} IS NULL AND ${table.hiddenAt} IS NULL`,
      ),
    check("feedback_language", sql`${table.locale} IN ('sk','en')`),
    check(
      "feedback_publication",
      sql`(${table.publishedAt} IS NULL AND ${table.publishedBy} IS NULL AND ${table.excerpt} IS NULL) OR (${table.publishedAt} IS NOT NULL AND ${table.publishedBy} IS NOT NULL AND ${table.excerpt} IS NOT NULL AND length(trim(${table.excerpt})) BETWEEN 1 AND 300)`,
    ),
    check(
      "feedback_hidden",
      sql`(${table.hiddenAt} IS NULL) = (${table.hiddenBy} IS NULL)`,
    ),
  ],
);

/** What a response praises and criticises, once staff have checked the
 *  suggestion. No row means the suggestion still counts. */
export const feedbackLabels = sqliteTable("feedbackLabel", {
  orderId: text()
    .primaryKey()
    .references(() => feedback.orderId, { onDelete: "cascade" }),
  labels: json()
    .$type<{ topic: string; mood: "praise" | "criticism" }[]>()
    .notNull(),
  changedBy: text(),
  changedAt: integer().notNull(),
});

/** What the team needs to remember about an order or a customer. Customers
 *  never see it. */
export const staffNotes = sqliteTable(
  "staffNote",
  {
    id: text().primaryKey(),
    orderId: text()
      .unique()
      .references(() => orders.id, { onDelete: "cascade" }),
    userId: text()
      .unique()
      .references(() => users.id, { onDelete: "cascade" }),
    body: text().notNull(),
    changedBy: text(),
    changedAt: integer().notNull(),
  },
  (table) => [
    check(
      "staff_note_subject",
      sql`(${table.orderId} is null) <> (${table.userId} is null)`,
    ),
  ],
);

export const feedbackPolicy = sqliteTable(
  "feedbackPolicy",
  {
    id: integer().primaryKey(),
    revision: integer().notNull(),
    rates: json().$type<number[]>().notNull().default([]),
    minimum: integer().notNull().default(0),
  },
  (table) => [check("single_policy", sql`${table.id} = 1`)],
);

export const photographers = sqliteTable("photographer", {
  userId: text()
    .primaryKey()
    .references(() => users.id),
  slug: text().unique(),
  name: text(),
  accent: text(),
  background: text(),
  typography: text({ enum: fonts }),
  tagline: text(),
  website: text(),
  logo: text(),
  /** Shown to clients in galleries. */
  phone: text(),
  /** Ends the message that goes with a link. */
  signature: text(),
});

/** Staff who asked to get shop alerts at their own address too. */
export const staffAlerts = sqliteTable("staffAlert", {
  userId: text()
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  created: text().notNull().default(now),
});

/** How far printing of one line of an order is. No row means not started. */
export const printJobs = sqliteTable(
  "printJob",
  {
    orderId: text()
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    itemId: text().notNull(),
    started: text().notNull(),
    finished: text(),
  },
  (table) => [
    primaryKey({ columns: [table.orderId, table.itemId] }),
    index("print_jobs_by_finished").on(table.finished),
  ],
);

/** A spoiled print that has to be made again. */
export const misprints = sqliteTable(
  "misprint",
  {
    id: id(),
    orderId: text()
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    itemId: text().notNull(),
    /** The id of one photo, or nothing for the whole line. */
    photo: text(),
    copies: integer().notNull(),
    reason: text().notNull(),
    created: text().notNull(),
    finished: text(),
  },
  (table) => [index("misprints_by_finished").on(table.finished, table.orderId)],
);

export const galleries = sqliteTable(
  "gallery",
  {
    id: id(),
    photographerId: text()
      .notNull()
      .references(() => photographers.userId),
    title: text().notNull(),
    created: text().notNull().default(now),
    revision: integer().notNull().default(0),
    retentionDays: integer().notNull().default(90),
    expiresAt: integer(),
    ownerLocale: text().notNull().default("sk"),
    coverId: text(),
    share: text(),
    host: text(),
    /** Whoever the photographer made it for, in their own words. */
    client: text(),
    allowDownload: integer({ mode: "boolean" }).notNull().default(true),
    allowPrint: integer({ mode: "boolean" }).notNull().default(true),
    /** When the current link was first opened and first downloaded from. */
    opened: integer(),
    downloaded: integer(),
    /** How many photos the client is meant to pick. */
    agreed: integer(),
    /** Only the photographer reads this. */
    note: text(),
    /** Digest of the password a client has to type as well. */
    password: text(),
    /** Clients only get previews with the studio's name across them. */
    watermark: integer({ mode: "boolean" }).notNull().default(false),
    /** Gets one reminder a week before the gallery ends, if asked for. */
    clientEmail: text(),
    remind: integer({ mode: "boolean" }).notNull().default(false),
  },
  (table) => [
    index("gallery_by_owner").on(table.photographerId, table.created),
  ],
);

export const galleryPhotos = sqliteTable(
  "galleryPhoto",
  {
    id: id(),
    galleryId: text()
      .notNull()
      .references(() => galleries.id),
    name: text().notNull(),
    size: integer().notNull(),
    created: text().notNull().default(now),
    ready: integer({ mode: "boolean" }).notNull().default(false),
    /** A named part of the gallery, such as the ceremony. */
    section: text(),
  },
  (table) => [index("photo_by_gallery").on(table.galleryId, table.created)],
);

/** Photos a client picked and sent to the photographer, with notes. */
export const gallerySelections = sqliteTable(
  "gallerySelection",
  {
    id: id(),
    galleryId: text()
      .notNull()
      .references(() => galleries.id, { onDelete: "cascade" }),
    name: text(),
    photos: json().$type<{ id: string; note?: string }[]>().notNull(),
    sent: integer().notNull(),
    seen: integer(),
  },
  (table) => [index("selection_by_gallery").on(table.galleryId, table.sent)],
);

export const bankSync = sqliteTable("bankSync", {
  source: text().primaryKey(),
  cursor: text().notNull(),
  lastSync: text().notNull(),
});

export const bankMovements = sqliteTable(
  "bankMovement",
  {
    id: text().primaryKey(),
    source: text().notNull(),
    booked: text().notNull(),
    reference: text(),
    cents: integer().notNull(),
    currency: text().notNull(),
    orderId: text().references(() => orders.id),
    reason: text().notNull(),
    invoiceEvent: text().unique(),
    reviewed: text(),
    reviewer: text(),
    decision: text(),
    /** Who sent it, as the bank wrote it. */
    sender: text(),
  },
  (t) => [
    index("unreviewed_transfers").on(t.reviewed, t.booked),
    index("movement_by_order").on(t.orderId),
  ],
);

export const orderCorrections = sqliteTable(
  "orderCorrection",
  {
    id: id(),
    orderId: text()
      .notNull()
      .references(() => orders.id),
    version: integer().notNull(),
    requestedBy: text().references(() => users.id, { onDelete: "set null" }),
    requestedAt: text().notNull().default(now),
    flags: json().$type<RequestItem[]>().notNull(),
    uploads: json().$type<OrderItemFilePayload[]>().notNull().default([]),
    response: json().$type<Reply>(),
    submittedAt: text(),
  },
  (table) => [
    uniqueIndex("correction_history").on(table.orderId, table.version),
    uniqueIndex("pending_correction")
      .on(table.orderId)
      .where(sql`${table.submittedAt} IS NULL`),
  ],
);

export const galleryRecipients = sqliteTable(
  "galleryRecipient",
  {
    galleryId: text()
      .notNull()
      .references(() => galleries.id),
    userId: text()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    invitation: text().notNull(),
    locale: text().notNull(),
    downloaded: integer(),
  },
  (t) => [primaryKey({ columns: [t.galleryId, t.userId] })],
);

export const orderPhotos = sqliteTable(
  "orderPhoto",
  {
    objectKey: text().notNull(),
    orderId: text()
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
  },
  (table) => [
    primaryKey({ columns: [table.objectKey, table.orderId] }),
    index("photos_by_order").on(table.orderId),
  ],
);

export const retentionLog = sqliteTable("retentionLog", {
  key: text().primaryKey(),
  since: integer().notNull(),
  state: text().notNull(),
  reason: text().notNull(),
});

/** Every version of the shop's contact and company details, see
 *  lib/shop-details.ts. The newest one is in use and none is ever edited. */
export const shopDetails = sqliteTable("shopDetails", {
  id: integer().primaryKey(),
  details: json().$type<ShopDetails>().notNull(),
  changedBy: text().references(() => users.id, { onDelete: "set null" }),
  changedAt: integer().notNull(),
});

export const invoices = sqliteTable(
  "invoice",
  {
    id: id(),
    orderId: text()
      .notNull()
      .references(() => orders.id),
    kind: text({ enum: ["advance", "supply", "correction"] }).notNull(),
    originalId: text().references((): AnySQLiteColumn => invoices.id),
    sellerId: text().notNull(),
    series: text().notNull(),
    sequence: integer().notNull(),
    number: text().notNull().unique(),
    event: text().notNull().unique(),
    issuedAt: text().notNull(),
    issuedBy: text().notNull(),
    issueDate: text().notNull(),
    supplyDate: text().notNull(),
    currency: text().notNull().default("EUR"),
    netCents: integer().notNull(),
    vatCents: integer().notNull(),
    grossCents: integer().notNull(),
    appliedCents: integer().notNull(),
    balanceCents: integer().notNull(),
    snapshot: json().notNull(),
  },
  (t) => [
    uniqueIndex("invoice_series").on(t.sellerId, t.series, t.sequence),
    uniqueIndex("invoice_supply")
      .on(t.orderId)
      .where(sql`${t.kind}='supply'`),
    index("invoice_order").on(t.orderId, t.issuedAt),
    index("invoice_link").on(t.originalId),
    check(
      "invoice_kind",
      sql`(${t.kind} IN ('advance','supply') AND ${t.originalId} IS NULL) OR (${t.kind}='correction' AND ${t.originalId} IS NOT NULL AND ${t.originalId}<>${t.id})`,
    ),
    check(
      "invoice_amounts",
      sql`${t.currency}='EUR' AND ${t.grossCents}=${t.netCents}+${t.vatCents} AND ${t.balanceCents}=${t.grossCents}-${t.appliedCents} AND ${t.appliedCents} BETWEEN 0 AND max(0,${t.grossCents}) AND (${t.kind}='correction' OR ${t.grossCents}>0)`,
    ),
    check(
      "invoice_number",
      sql`${t.sequence}>0 AND ${t.number}=${t.series}||'-'||printf('%06d',${t.sequence})`,
    ),
  ],
);

export const refundDrafts = sqliteTable(
  "refundDraft",
  {
    id: id(),
    creditId: text()
      .notNull()
      .unique()
      .references(() => invoices.id),
    orderId: text()
      .notNull()
      .references(() => orders.id),
    paymentId: text().references(() => bankMovements.id),
    cents: integer().notNull(),
    beneficiary: text().notNull(),
    iban: text().notNull(),
    preparedBy: text().notNull(),
    preparedAt: text().notNull().default(now),
    submittedBy: text(),
    submittedAt: text(),
    instruction: text().unique(),
    settledId: text()
      .unique()
      .references(() => bankMovements.id),
    status: text().notNull().default("draft"),
  },
  (t) => [
    index("refund_order").on(t.orderId),
    check("refund_amount", sql`${t.cents}>0`),
    check(
      "refund_status",
      sql`${t.status} IN ('draft','submitting','review','pending','rejected','settled')`,
    ),
  ],
);

export const invoiceDeliveries = sqliteTable(
  "invoiceDelivery",
  {
    invoiceId: text()
      .primaryKey()
      .references(() => invoices.id),
    idempotencyKey: text().notNull().unique(),
    sender: text().notNull(),
    receiver: text().notNull(),
    payload: text().notNull(),
    checksum: text().notNull().unique(),
    state: text().notNull(),
    providerId: text().unique(),
    messageId: text(),
    attemptedAt: text(),
    checkedAt: text(),
    sentAt: text(),
    deliveredAt: text(),
    report: json(),
    reason: text(),
  },
  (t) => [
    index("invoice_delivery_state").on(t.state, t.checkedAt),
    index("invoice_delivery_attention")
      .on(t.attemptedAt)
      .where(
        sql`${t.state}<>'delivered' OR (json_extract(${t.report},'$.state') IS NOT 'not_required' AND coalesce(json_extract(${t.report},'$.outcome'),json_extract(${t.report},'$.c5ResponseCode'),'') NOT IN ('accepted','AP'))`,
      ),
    check(
      "invoice_delivery_state_valid",
      sql`${t.state} IN ('ready','sending','unknown','pending','delivered','failed') AND (${t.state} NOT IN ('pending','delivered') OR ${t.providerId} IS NOT NULL) AND (${t.state}<>'delivered' OR ${t.deliveredAt} IS NOT NULL)`,
    ),
    check(
      "invoice_delivery_payload",
      sql`length(${t.payload}) > 0 AND length(${t.checksum}) = 64 AND ${t.checksum} NOT GLOB '*[^0-9a-f]*' AND ${t.sender} <> ${t.receiver}`,
    ),
  ],
);

export const accountingReports = sqliteTable(
  "accountingReport",
  {
    revision: text().primaryKey(),
    period: text().notNull(),
    generated: text().notNull(),
    actor: text().notNull(),
    report: text().notNull(),
  },
  (t) => [
    index("accounting_month").on(t.period, t.generated),
    check(
      "accounting_period",
      sql`length(${t.period})=7 AND length(${t.revision})=64 AND json_valid(${t.report}) AND json_extract(${t.report}, '$.period') IS ${t.period}`,
    ),
  ],
);

/** The version of a month the accountant has received. */
export const accountingSent = sqliteTable("accountingSent", {
  period: text().primaryKey(),
  revision: text().notNull(),
  sentAt: integer().notNull(),
  sentBy: text().notNull(),
});

/** Problems somebody has put off. They come back by themselves. */
export const postponed = sqliteTable("postponed", {
  key: text().primaryKey(),
  until: integer().notNull(),
  changedBy: text().notNull(),
});

/** What a product looked like before each change. */
export const productVersions = sqliteTable(
  "productVersion",
  {
    id: integer().primaryKey({ autoIncrement: true }),
    productId: text()
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    value: text().notNull(),
    changedBy: text().notNull(),
    changedAt: integer().notNull(),
  },
  (t) => [index("version_by_product").on(t.productId, t.id)],
);

export const invoiceFailures = sqliteTable(
  "invoiceFailure",
  {
    orderId: text()
      .notNull()
      .references(() => orders.id),
    kind: text().notNull(),
    previousId: text().references(() => invoices.id),
    reason: text().notNull(),
    attemptedAt: text().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.orderId, t.kind] }),
    check(
      "invoice_failure_kind",
      sql`${t.kind} IN ('advance','supply','correction') AND (${t.kind}='correction')=(${t.previousId} IS NOT NULL)`,
    ),
    check(
      "invoice_failure_reason",
      sql`${t.reason} IN ('ledger','provider','validation')`,
    ),
  ],
);

// Only explicitly enrolled, verified Pixea logins can use production MCP.
// Keep the enrollment tied to the approved address if an admin edits the user.
export const mcpBeta = sqliteTable("mcpBeta", {
  userId: text()
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  email: text().notNull(),
});

// A connection is scoped to one OAuth resource and one Pixea principal.
// Only digests of the random OAuth credentials are persisted.
export const mcpGrants = sqliteTable(
  "mcpGrant",
  {
    mfaMethod: text(),
    id: text().primaryKey(),
    server: text().notNull(),
    origin: text().notNull(),
    client: text().notNull(),
    callback: text().notNull(),
    challenge: text().notNull(),
    principal: text().notNull(),
    identity: text().notNull(),
    created: integer().notNull(),
    expires: integer().notNull(),
    code: text().unique(),
    access: text().unique(),
    until: integer(),
    refresh: text().unique(),
    betaUserId: text().references(() => mcpBeta.userId, {
      onDelete: "cascade",
    }),
  },
  (table) => [
    index("mcpGrant_beta").on(table.betaUserId),
    index("mcpGrant_owner").on(table.principal),
    index("mcpGrant_expiry").on(table.expires),
  ],
);

export const mcpReviews = sqliteTable(
  "mcpReview",
  {
    id: text().primaryKey(),
    grantId: text()
      .notNull()
      .references(() => mcpGrants.id, { onDelete: "cascade" }),
    tool: text().notNull(),
    payload: text(),
    expires: integer().notNull(),
    state: text().notNull(),
    result: text(),
  },
  (table) => [
    index("mcpReview_owner").on(table.grantId),
    index("mcpReview_expiry").on(table.expires),
  ],
);

export const mcpDrafts = sqliteTable(
  "mcpDraft",
  {
    grantId: text()
      .notNull()
      .references(() => mcpGrants.id, { onDelete: "cascade" }),
    topic: text().notNull(),
    payload: text().notNull(),
    expires: integer().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.grantId, table.topic] }),
    index("mcpDraft_expiry").on(table.expires),
  ],
);

/** What admins set up themselves. The newest row of a key is in force and the
 *  older ones are its history. */
export const settingVersions = sqliteTable(
  "settingVersion",
  {
    id: integer().primaryKey({ autoIncrement: true }),
    key: text().notNull(),
    value: json().notNull(),
    changedBy: text().references(() => users.id, { onDelete: "set null" }),
    changedAt: integer().notNull(),
  },
  (table) => [index("settingVersion_key").on(table.key, table.id)],
);

export const deliverySettings = sqliteTable("deliverySettings", {
  id: integer().primaryKey(),
  packeta: integer().notNull(),
  dpd: integer().notNull(),
  cod: integer().notNull(),
  locations: json().$type<string[]>().notNull(),
});

export const packetaDraft = sqliteTable("packetaDraft", {
  orderId: text()
    .primaryKey()
    .references(() => orders.id, { onDelete: "cascade" }),
  state: text().notNull(),
  barcode: text(),
  created: integer().notNull(),
});

/** A packed order that has not been handed over, or how it was sent. */
export const parcels = sqliteTable("parcel", {
  orderId: text()
    .primaryKey()
    .references(() => orders.id, { onDelete: "cascade" }),
  packed: text().notNull(),
  /** Typed in by staff. Packeta keeps its own in packetaDraft. */
  tracking: text(),
});

/** What staff know about a material besides its price in the products. Products
 *  name it, so the name and the unit are its key. */
export const supplies = sqliteTable(
  "supply",
  {
    name: text().notNull(),
    unit: text().notNull(),
    supplier: text().notNull().default(""),
    /** Calendar days from ordering to delivery. */
    leadDays: integer().notNull().default(7),
    /** How much one package holds. */
    pack: real(),
    /** On its way from the supplier. */
    ordered: real(),
    orderedAt: integer(),
  },
  (table) => [primaryKey({ columns: [table.name, table.unit] })],
);

/** Counts and deliveries. What was used comes from the orders. */
export const stockMoves = sqliteTable(
  "stockMove",
  {
    id: integer().primaryKey({ autoIncrement: true }),
    /** Sending the same form twice changes nothing. */
    request: text().notNull(),
    name: text().notNull(),
    unit: text().notNull(),
    kind: text().$type<"count" | "delivery">().notNull(),
    quantity: real().notNull(),
    unitCost: real(),
    at: text().notNull(),
    changedBy: text(),
  },
  (table) => [
    uniqueIndex("stock_moves_by_request").on(
      table.request,
      table.name,
      table.unit,
    ),
    index("stock_moves_by_material").on(table.name, table.unit, table.kind),
  ],
);

export const packetaCheck = sqliteTable("packetaCheck", {
  id: integer().primaryKey(),
  state: text().notNull(),
  branches: integer(),
  boxes: integer(),
  checkedAt: integer(),
});

export const mfaFactors = sqliteTable(
  "mfaFactor",
  {
    id: text().primaryKey(),
    userId: text()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text({ enum: ["totp", "passkey"] }).notNull(),
    value: text().notNull(),
    counter: integer().notNull().default(0),
    created: integer().notNull(),
  },
  (table) => [index("mfaFactor_owner").on(table.userId)],
);

export const mfaRecovery = sqliteTable(
  "mfaRecovery",
  {
    digest: text().primaryKey(),
    userId: text()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
  },
  (table) => [index("mfaRecovery_owner").on(table.userId)],
);

export const mfaChallenges = sqliteTable("mfaChallenge", {
  token: text()
    .primaryKey()
    .references(() => sessions.sessionToken, {
      onDelete: "cascade",
      onUpdate: "cascade",
    }),
  purpose: text().notNull(),
  value: text().notNull(),
  expires: integer().notNull(),
});

export const mfaLimits = sqliteTable(
  "mfaLimit",
  {
    bucket: text().primaryKey(),
    attempts: integer().notNull(),
    expires: integer().notNull(),
  },
  (table) => [index("mfaLimit_expiry").on(table.expires)],
);
