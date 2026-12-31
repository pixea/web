import { z } from "zod";
import { sequence } from "@/shop/sequence";
import { rewardTestsEnabled } from "@/shop/rewards";
import { GET as inventory } from "@/app/api/gallery/inventory/route";
import { eq, desc } from "drizzle-orm";
import getDb from "@/db";
import {
  bankMovements,
  customerPrices,
  photographers,
  products,
  users,
  invoices,
} from "@/db/schema";
import { checks } from "@/app/[locale]/orders/attention/checks";
import { findOrders } from "@/app/[locale]/orders/lookup";
import { review } from "@/app/[locale]/orders/feedback/actions";
import { history, send } from "@/app/[locale]/orders/messages/actions";
import { inboxRows, threadRows } from "@/shop/support-reads";
import { markHandled, inboxEnabled } from "@/shop/support-mail";
import { settleOrder } from "@/app/[locale]/orders/actions";
import { recordMaterials } from "@/app/[locale]/orders/[id]/record";
import { printJob, missingPhotos } from "@/app/[locale]/orders/photos";
import { setPhotographer } from "@/app/[locale]/gallery/actions";
import { saveCustomerPrice } from "@/app/[locale]/users/[id]/save-price";
import { saveUserAction, deleteUserAction } from "@/app/[locale]/users/actions";
import {
  saveProductAction,
  deleteProductAction,
  generateProductDraftAction,
} from "@/app/[locale]/products/actions";
import { saveFeedbackPolicy } from "@/app/[locale]/rewards/actions";
import * as transfers from "@/app/[locale]/orders/transfers/actions";
import { exportMonth } from "@/app/[locale]/orders/accounting/actions";
import { monthly, saved } from "@/shop/accounting/month";
import { marginReport } from "@/shop/margin";
import { groupAttention, stages } from "@/shop/attention";
import { listStaffOrders } from "@/shop/staff-orders";
import { conversation } from "@/shop/conversation";
import { findOrder } from "@/shop/orders";
import { reviewQueue } from "@/shop/feedback";
import { pendingMail } from "@/shop/outbox";
import { entriesSchema, rulesSchema } from "@/shop/materials";
import { target } from "@/shop/transfer-link";
import { instruction } from "@/shop/invoices/model";
import { confirmIssue, resend, reviewDelivery } from "@/shop/invoices/actions";
import { requestCorrection } from "@/shop/corrections/actions";
import { enabled, requests } from "@/shop/corrections/records";
import { changeRefund } from "@/shop/refunds/actions";
import * as production from "@/shop/production";
import { auth } from "@/auth";
import { db } from "./oauth";
import {
  form,
  id,
  page,
  revision,
  text,
  tool,
  card,
  required,
  Problem,
} from "./tools";

const order = { orderId: id };
const versioned = { ...order, revision };
const optional = z.string().max(254).optional();
const queue = { stage: z.enum(stages).optional(), page };
const period = z.string().regex(/^\d{4}-\d{2}$/);
async function current(orderId: string) {
  return required(await findOrder(orderId));
}
async function changeReview(a: { orderId: string }) {
  const o = await current(a.orderId);
  return {
    change: a,
    reference: o.reference,
    status: o.status,
    total: o.total,
    paid: o.paid,
    revision: o.revision,
    cancelledAt: o.cancelledAt,
    photoHold: o.photoHold,
  };
}
const confirm = { review: changeReview };
const getUser = async (userId: string) =>
  required(
    await getDb().query.users.findFirst({
      columns: { cart: false },
      where: eq(users.id, userId),
    }),
  );
const getProduct = async (productId: string) =>
  required(
    await getDb().query.products.findFirst({
      where: eq(products.id, productId),
    }),
  );
const record = z.record(z.string(), z.unknown());
export const staffTools = [
  tool(
    "photo_inventory",
    "Inspect storage, retention and orphan counts with optional cursor.",
    { cursor: z.string().max(4096).optional() },
    "read",
    async (a, c) => {
      const res = await inventory(
        new Request(
          c.origin +
            "/api/gallery/inventory?" +
            new URLSearchParams(a.cursor ? { cursor: a.cursor } : {}),
        ),
      );
      return res.ok ? res.json() : null;
    },
  ),
  tool(
    "pending_orders",
    "Print queue, oldest first within each stage. Totals in euro cents.",
    queue,
    "read",
    async (a) =>
      listStaffOrders(db(), (await auth())?.user, {
        ...a,
        history: false,
        corrections: enabled(),
      }),
    card,
  ),
  tool(
    "order_history",
    "Delivered and cancelled jobs, newest first.",
    { page },
    "read",
    async (a) =>
      listStaffOrders(db(), (await auth())?.user, {
        ...a,
        history: true,
        corrections: false,
      }),
    card,
  ),
  tool(
    "search_orders",
    "Find orders by #reference, phone or email.",
    { query: z.string().max(254), page },
    "read",
    async (a) => ({ orders: await findOrders(a.query, a.page - 1) }),
    card,
  ),
  tool(
    "attention",
    "Show exceptions, overdue jobs, open replies, bank and delivery issues.",
    { reason: optional, hours: z.int().min(0).max(168).default(0), page },
    "read",
    async (a, c) => {
      const { now, sources, limits } = await checks(c.locale);
      const rows = groupAttention(sources, a.reason || "", a.hours, now);
      return {
        limits,
        items: rows.slice((a.page - 1) * 40, a.page * 40),
        count: rows.length,
      };
    },
  ),
  tool(
    "order_details",
    "Accepted job, print options, costs, delivery, payments and corrections.",
    order,
    "read",
    async ({ orderId }, c) => {
      const o = await current(orderId);
      return {
        id: o.id,
        reference: o.reference,
        status: o.status,
        revision: o.revision,
        created: o.created,
        cancelledAt: o.cancelledAt,
        photoExpires: o.photoExpires,
        photoHold: o.photoHold,
        paid: o.paid,
        settledAt: o.settledAt,
        total: o.total,
        snapshot: o.snapshot,
        materials: o.materialActuals,
        estimates: o.materialEstimates,
        corrections: enabled() ? await requests(o.id) : [],
        url: c.origin + "/en/orders/" + encodeURIComponent(o.id),
      };
    },
  ),
  tool(
    "print_files",
    "Check originals, copies and crop. Open the protected original or complete production ZIP as signed-in staff.",
    { ...order, page },
    "read",
    async ({ orderId, page }, c) => {
      const o = await current(orderId);
      if (
        !o.photoHold &&
        o.photoExpires !== null &&
        o.photoExpires <= Date.now()
      )
        throw new Problem("Photos expired");
      const { originals } = printJob(o, c.locale);
      const files = originals.slice((page - 1) * 30, page * 30);
      const missing = await missingPhotos(files);
      const url = c.origin + "/api/staff/orders/" + encodeURIComponent(o.id);
      return {
        archive: url + "?archive=1&locale=" + c.locale,
        count: originals.length,
        files: files.map(({ key, ...f }) => {
          const link = url + "?line=" + f.line + "&photo=" + f.photo;
          return {
            ...f,
            crop: o.snapshot.lines[f.line].item.files.items[f.photo].crop,
            available: !missing.has(key),
            ...(!missing.has(key) && {
              original: link,
              preview: link + "&preview=1",
            }),
          };
        }),
      };
    },
  ),
  tool(
    "update_order",
    "Advance the job or send a note at its current stage. Use the latest revision.",
    {
      ...versioned,
      status: z.enum(sequence),
      note: z.string().max(2000).optional(),
    },
    "review",
    async (a) => {
      const o = await current(a.orderId);
      if (o.revision !== a.revision) throw new Problem("Order changed");
      const latest = (await conversation(o.id)).findLast((m) => m.pending)?.id;
      await production.update(o.id, a.revision, latest ?? null, form(a));
      const next = await current(o.id);
      return next.revision === a.revision + 1 && next.status === a.status
        ? { status: next.status, revision: next.revision }
        : false;
    },
    confirm,
  ),
  tool(
    "cancel_order",
    "Cancel an unpaid new job with an optional message.",
    { ...versioned, message: optional },
    "review",
    async (a) => {
      await production.cancelOrder(
        a.orderId,
        a.revision,
        form({ ...a, confirmed: "yes" }),
      );
      return !!(await current(a.orderId)).cancelledAt;
    },
    confirm,
  ),
  tool(
    "set_photo_hold",
    "Keep photos available or release a retention hold.",
    { ...order, hold: z.boolean() },
    "review",
    async (a) => {
      await production.holdOrder(a.orderId, !a.hold);
      return (await current(a.orderId)).photoHold === a.hold;
    },
    confirm,
  ),
  tool(
    "record_materials",
    "Record actual materials and waste for a print line.",
    { ...order, itemId: id, entries: entriesSchema },
    "review",
    async (a) => {
      const prev = (await current(a.orderId)).materialActuals?.find(
        (m) => m.itemId === a.itemId,
      );
      return recordMaterials(a.orderId, a.itemId, prev ?? null, a.entries);
    },
    {
      review: async (a) => ({
        ...(await changeReview(a)),
        previous: (await current(a.orderId)).materialActuals,
      }),
    },
  ),
  tool(
    "request_correction",
    "Flag an order, line or photo for customer correction.",
    {
      ...order,
      version: revision,
      flags: z
        .array(
          z.object({ line: id.optional(), photo: id.optional(), note: text }),
        )
        .min(1),
    },
    "review",
    async (a) => requestCorrection(a.orderId, a.version, a.flags),
    confirm,
  ),
  tool(
    "order_messages",
    "Read the order conversation and pending notifications.",
    order,
    "read",
    async (a) => ({
      entries: await conversation(a.orderId),
      pending: await pendingMail(db(), a.orderId),
    }),
  ),
  tool(
    "resolve_replies",
    "Mark incoming replies through the selected entry as resolved.",
    { ...order, latest: id },
    "review",
    async (a) => {
      await production.markRead(a.orderId, a.latest);
      return {
        remaining: (await conversation(a.orderId)).filter((m) => m.pending)
          .length,
      };
    },
    confirm,
  ),
  tool(
    "resolve_inbound",
    "Mark a manually checked incoming mail event as reviewed.",
    { reference: id },
    "review",
    async (a) =>
      (
        await db()
          .prepare(
            "UPDATE orderReply SET reviewed=? WHERE id=? AND body IS NULL AND reviewed IS NULL",
          )
          .bind(new Date().toISOString(), "resend-" + a.reference)
          .run()
      ).meta.changes === 1,
  ),
  tool(
    "message_history",
    "Search sent messages by email, order or phone.",
    { query: z.string().max(254), page },
    "read",
    async (a) => history(a.query, a.page - 1),
  ),
  tool(
    "support_inbox",
    "Read incoming messages or a thread when the shop inbox is enabled.",
    { threadId: id.optional(), page },
    "read",
    async (a) => {
      if (!inboxEnabled()) throw new Problem("Inbox disabled on this site");
      return a.threadId ? threadRows(a.threadId) : inboxRows(a.page - 1);
    },
  ),
  tool(
    "resolve_support",
    "Mark a support message handled.",
    { messageId: id },
    "review",
    async (a) =>
      inboxEnabled() &&
      (await markHandled(db(), a.messageId).run()).meta.changes === 1,
  ),
  tool(
    "send_message",
    "Send an order note or direct mail. Outbound mail stays disabled on preview.",
    {
      orderId: id.nullable(),
      replyId: id.optional(),
      email: z.email(),
      locale: z.enum(["sk", "en"]),
      subject: id,
      body: text,
    },
    "review",
    async (a) => send({ ...a, nonce: crypto.randomUUID() }),
  ),
  tool(
    "outbox",
    "Check, retry or reconcile an ambiguous notification after verifying provider delivery.",
    {
      ...order,
      operation: z.enum(["check", "retry", "accepted", "rejected"]),
      messageId: id.optional(),
    },
    "review",
    async (a) => {
      if (a.operation === "check") await production.verify(a.orderId);
      else if (a.operation === "retry") await production.retry(a.orderId);
      else
        await production.resolve(
          a.orderId,
          required(
            (await pendingMail(db(), a.orderId)).find(
              (m) => m.id === a.messageId,
            ),
          ),
          form({ provider: a.operation }),
        );
      return { pending: await pendingMail(db(), a.orderId) };
    },
  ),
  tool(
    "feedback_queue",
    "List anonymous feedback waiting for moderation.",
    { page },
    "read",
    async (a, c) => (await reviewQueue(db(), c.userId, a.page)).results,
  ),
  tool(
    "moderate_feedback",
    "Publish an anonymous excerpt or hide a quote.",
    {
      ...versioned,
      action: z.enum(["publish", "hide"]),
      excerpt: text.optional(),
    },
    "review",
    async (a) => (await review(a.orderId, a.revision, null, form(a))) === null,
    confirm,
  ),
  tool(
    "record_payment",
    "Record receipt of the full order amount, in euro cents.",
    {
      ...order,
      method: z.enum(["collection", "transfer"]),
      cents: z.int().positive(),
    },
    "review",
    async (a) => settleOrder(a.orderId, a.method, a.cents),
    confirm,
  ),
  tool(
    "bank_transfer",
    "Inspect a transfer or find a matching order by reference if bank matching is enabled.",
    { id, reference: id.optional() },
    "read",
    async (a) =>
      a.reference
        ? transfers.findOrder(a.id, a.reference)
        : getDb().query.bankMovements.findFirst({
            where: eq(bankMovements.id, a.id),
          }),
  ),
  tool(
    "review_transfer",
    "Leave a bank movement note or close a review.",
    { id, version: revision, kind: z.enum(["note", "close"]), text },
    "review",
    async (a) => transfers.review(a.id, a.version, a.kind, a.text),
  ),
  tool(
    "link_transfer",
    "Assign an eligible bank transfer to the reviewed order. Requires live matching.",
    { id, version: revision, target, note: text.optional() },
    "review",
    async (a) => transfers.confirmLink(a.id, a),
  ),
  tool(
    "invoices",
    "List invoice numbers and protected PDFs.",
    order,
    "read",
    async (a, c) =>
      (
        await getDb().query.invoices.findMany({
          where: eq(invoices.orderId, a.orderId),
          columns: { id: true, number: true, kind: true },
        })
      ).map((i) => ({
        ...i,
        url:
          c.origin +
          "/api/invoices/" +
          encodeURIComponent(a.orderId) +
          "/" +
          encodeURIComponent(i.id),
      })),
  ),
  tool(
    "issue_invoice",
    "Issue a document when invoicing is enabled.",
    {
      ...versioned,
      request: instruction,
      structured: z.boolean().default(false),
    },
    "review",
    async (a) => confirmIssue(a.orderId, a.revision, a.request, a.structured),
    confirm,
  ),
  tool(
    "invoice_delivery",
    "Check, dispatch or resend an issued document.",
    { ...order, id, operation: z.enum(["check", "dispatch", "resend"]) },
    "review",
    async (a) =>
      a.operation === "resend"
        ? resend(a.orderId, a.id, crypto.randomUUID())
        : reviewDelivery(a.orderId, a.id, a.operation === "dispatch"),
    confirm,
  ),
  tool(
    "refund",
    "Prepare, discard or submit a refund where bank refunds are enabled.",
    {
      ...order,
      request: z.discriminatedUnion("action", [
        z.object({
          action: z.literal("prepare"),
          creditId: id,
          recipient: z.object({ iban: id, beneficiary: id }),
        }),
        z.object({ action: z.enum(["discard", "submit"]), id }),
      ]),
    },
    "review",
    async (a) => changeRefund(a.orderId, a.request),
    confirm,
  ),
  tool(
    "accounting_month",
    "Review a monthly report (YYYY-MM) or an archived version.",
    { period, revision: id.optional() },
    "read",
    async (a) =>
      a.revision ? saved(db(), a.period, a.revision) : monthly(db(), a.period),
  ),
  tool(
    "export_month",
    "Capture the reviewed monthly accounting export.",
    { period, revision: id },
    "review",
    async (a, c) => ({
      report: await exportMonth(a.period, a.revision),
      download:
        c.origin +
        "/en/orders/accounting?period=" +
        a.period +
        "&version=" +
        encodeURIComponent(a.revision),
    }),
  ),
  tool(
    "margin_report",
    "Revenue, cost, margin and waste by product or date range.",
    {
      from: optional,
      to: optional,
      product: optional,
      missing: optional,
      waste: optional,
      page,
    },
    "read",
    async (a, c) =>
      marginReport(db(), c.locale, { ...a, page: String(a.page) }),
  ),
  tool(
    "users",
    "List accounts or inspect a specific user with professional approval and agreed prices.",
    { userId: id.optional(), page, search: optional },
    "read",
    async (a) => {
      if (a.userId)
        return {
          profile: await getUser(a.userId),
          professional: await getDb().query.photographers.findFirst({
            where: eq(photographers.userId, a.userId),
          }),
          prices: await getDb().query.customerPrices.findMany({
            where: eq(customerPrices.userId, a.userId),
          }),
        };
      const q = a.search?.trim() || "";
      return (
        await db()
          .prepare(
            "SELECT id,name,email,role,updated FROM user WHERE instr(lower(coalesce(name,'')||' '||coalesce(email,'')),lower(?))>0 ORDER BY created DESC,id LIMIT 40 OFFSET ?",
          )
          .bind(q, (a.page - 1) * 40)
          .all()
      ).results;
    },
  ),
  tool(
    "save_user",
    "Edit an account including role. Pass updated from users.",
    {
      userId: id,
      updated: id,
      role: z.enum(["admin", "customer"]),
      email: z.email(),
      name: optional,
      phone: optional,
      company: optional,
      companyId: optional,
      taxId: optional,
      vatId: optional,
      image: optional,
      street: optional,
      additional: optional,
      city: optional,
      zip: optional,
      country: optional,
    },
    "review",
    async (a) => {
      const u = await getUser(a.userId);
      return saveUserAction(null, form({ ...u, ...u.address, ...a, id: u.id }));
    },
    { review: async (a) => ({ previous: await getUser(a.userId), change: a }) },
  ),
  tool(
    "delete_user",
    "Delete the specified user after reviewing the account.",
    { userId: id },
    "review",
    async (a) => deleteUserAction(null, form({ id: a.userId })),
    { review: async (a) => getUser(a.userId) },
  ),
  tool(
    "approve_professional",
    "Grant a verified user studio access or disable it and revoke gallery shares.",
    { userId: id, enabled: z.boolean() },
    "review",
    async (a) => {
      await setPhotographer(a.userId, a.enabled);
      return (
        (
          await getDb().query.photographers.findFirst({
            where: eq(photographers.userId, a.userId),
          })
        )?.enabled === a.enabled
      );
    },
    { review: async (a) => ({ user: await getUser(a.userId), change: a }) },
  ),
  tool(
    "customer_price",
    "Set a percent reduction or remove a customer price. Use null revision for new agreements.",
    {
      userId: id,
      productId: id,
      revision: id.nullable(),
      percent: z.int().min(1).max(99).nullable(),
    },
    "review",
    async (a) =>
      saveCustomerPrice(
        a.userId,
        a.productId,
        a.revision,
        null,
        form({ percent: a.percent, action: a.percent ? "save" : "remove" }),
      ),
  ),
  tool(
    "manage_products",
    "Inspect full product definitions including drafts, pricing and material rules.",
    { productId: id.optional(), page },
    "read",
    async (a) =>
      a.productId
        ? getProduct(a.productId)
        : getDb()
            .select({
              id: products.id,
              name: products.name,
              status: products.status,
              updated: products.updated,
            })
            .from(products)
            .orderBy(desc(products.created))
            .limit(40)
            .offset((a.page - 1) * 40),
  ),
  tool(
    "save_product",
    "Create or update a product with editor values and material rules. For edits pass id and updated.",
    {
      id: id.optional(),
      updated: id.optional(),
      values: record,
      materialRules: rulesSchema,
      settingsOnly: z.boolean().optional(),
    },
    "review",
    async (a) =>
      saveProductAction(
        null,
        form({
          ...a,
          id: a.id ?? "",
          values: JSON.stringify(a.values),
          materialRules: JSON.stringify(a.materialRules),
        }),
      ),
  ),
  tool(
    "draft_product",
    "Use the configured product drafting service if available.",
    {
      prompt: text,
      mode: z.enum(["create", "update"]),
      currentValues: record.optional(),
    },
    "edit",
    async (a) =>
      generateProductDraftAction(
        {},
        form({ ...a, currentValues: JSON.stringify(a.currentValues) }),
      ),
  ),
  tool(
    "delete_product",
    "Delete the reviewed product.",
    { productId: id },
    "review",
    async (a) => deleteProductAction(null, form({ id: a.productId })),
    { review: async (a) => getProduct(a.productId) },
  ),
  tool(
    "reward_policy",
    "Read the feedback rewards configuration.",
    {},
    "read",
    async () => {
      if (!rewardTestsEnabled()) return { enabled: false };
      return (
        (await getDb().query.feedbackPolicy.findFirst()) ?? {
          revision: 0,
          rates: [],
          minimum: 0,
        }
      );
    },
  ),
  tool(
    "save_reward_policy",
    "Update a feedback test policy where enabled.",
    { revision, policy: record },
    "review",
    async (a) => saveFeedbackPolicy(a.revision, a.policy),
  ),
];
