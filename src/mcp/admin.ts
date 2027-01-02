import {
  defaults as deliveryDefaults,
  savedDelivery,
} from "@/shop/current-shipping";
import {
  materialKey,
  stockChange,
  stockHistory,
  stockReport,
} from "@/shop/stock";
import { changeStockAction } from "@/shop/stock-actions";
import { saveDelivery } from "@/shop/settings/delivery";
import { savePreferenceAction } from "@/shop/settings/preference-actions";
import {
  preferenceHistory,
  preferenceKeys,
  readPreferences,
  revisionOf,
} from "@/shop/settings/preferences";
import { checkDetails, saveDetails } from "@/shop/settings/actions";
import { readSettings } from "@/shop/settings/read";
import { fields, type Values } from "@/shop/settings/fields";
import { locked } from "@/lib/shop-details";
import { enabled as invoicing } from "@/shop/invoices/ledger";
import { parseProduct } from "@/shop/products/validation";
import { productSchema } from "@/db/validation";
import { orderDocuments } from "./documents";
import { exportResult } from "./report";
import { reads } from "./reads";
import { z } from "zod";
import { sequence } from "@/shop/sequence";
import { rewardTestsEnabled } from "@/shop/rewards";
import { photoInventory } from "@/studios/storage";
import { eq, desc } from "drizzle-orm";
import getDb from "@/db";
import {
  bankMovements,
  customerPrices,
  photographers,
  products,
  users,
} from "@/db/schema";
import { checks } from "@/shop/attention-checks";
import { findOrders } from "@/shop/search-orders";
import { labelFeedback, review } from "@/shop/moderation";
import { history, send, resolveInbound } from "@/shop/messages";
import { inboxRows, threadRows } from "@/shop/support-reads";
import { markHandled, inboxEnabled } from "@/shop/support-mail";
import { settleOrder } from "@/shop/settlement";
import { recordMaterials } from "@/shop/record-materials";
import { printJob, missingPhotos } from "@/shop/print-job";
import { accountRoles, assignedRoles } from "@/lib/acl";
import { saveCustomerPrice } from "@/shop/save-price";
import { addCustomer, saveUserAction, deleteUserAction } from "@/shop/users";
import {
  saveProduct,
  arrangeProducts,
  deleteProductAction,
  showProduct,
  generateProductDraftAction,
} from "@/shop/products/actions";
import { saveFeedbackPolicy } from "@/shop/reward-policy";
import * as transfers from "@/shop/transfer-actions";
import { exportEdition, sendEdition } from "@/shop/accounting/export";
import {
  advanceJob,
  cancelJob,
  resolveThrough,
  setHold,
} from "@/shop/fulfilment";
import {
  finishPrinting,
  finishReprint,
  movePrinted,
  reopenPrinting,
  reportSpoiled,
  startPrinting,
} from "@/shop/print-progress";
import { archiveUrl } from "@/shop/print-archive";
import { printOrder, printQueue } from "@/shop/print-queue";
import { dispatchQueue, type Parcel } from "@/shop/dispatch-queue";
import {
  handOver,
  markDelivered,
  packOrder,
  unpackOrder,
} from "@/shop/dispatch";
import { monthly, saved, editions } from "@/shop/accounting/month";
import { marginReport } from "@/shop/margin";
import { paymentOverview, reminderFor } from "@/shop/payments";
import { remindPayment } from "@/shop/payment-actions";
import { attentionKey, groupAttention } from "@/shop/attention";
import { postponeProblems } from "@/shop/postpone-actions";
import { listStaffOrders } from "@/shop/staff-orders";
import { conversation } from "@/shop/conversation";
import { findOrder } from "@/shop/orders";
import { reviewQueue } from "@/shop/feedback";
import { customerDetail } from "@/shop/customers";
import { readNote } from "@/shop/staff-note";
import { saveNote } from "@/shop/staff-note-actions";
import { staffSearch } from "@/shop/staff-search";
import {
  deliveredSince,
  feedbackEntries,
  rewardResult,
  summarize,
  topics,
} from "@/shop/feedback-insights";
import { pendingMail } from "@/shop/outbox";
import { entriesSchema, rulesSchema } from "@/shop/materials";
import { target } from "@/shop/transfer-link";
import { instruction } from "@/shop/invoices/model";
import { confirmIssue, resend, reviewDelivery } from "@/shop/invoices/actions";
import { requestCorrection } from "@/shop/corrections/actions";
import { enabled, requests } from "@/shop/corrections/records";
import { changeRefund } from "@/shop/refunds/actions";
import * as production from "@/shop/production";
import { version, visibleReleases } from "@/changelog";
import { auth } from "@/auth";
import { betaMember, db } from "./oauth";
import { mcpMember } from "@/db/permissions";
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

const noteSubject = z.union([
  z.strictObject({ order: z.string().min(1).max(100) }),
  z.strictObject({ user: z.string().min(1).max(100) }),
]);
const order = { orderId: id };
const versioned = { ...order, revision };
const optional = z.string().max(254).optional();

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
const getUser = async (userId: string) => {
  const user = required(
    await getDb().query.users.findFirst({
      columns: { cart: false, role: false },
      where: eq(users.id, userId),
    }),
  );
  return {
    ...user,
    roles: assignedRoles(user.roles),
    mcpBeta: await betaMember({ ...user, verified: !!user.emailVerified }),
  };
};
const getProduct = async (productId: string) =>
  required(
    await getDb().query.products.findFirst({
      where: eq(products.id, productId),
    }),
  );
const record = z.record(z.string(), z.unknown());
const values = z.strictObject(
  Object.fromEntries(fields.map((key) => [key, z.string().max(512)])) as Record<
    keyof Values,
    z.ZodString
  >,
);
async function validateSettings(input: Values, revision: number) {
  const settings = await readSettings(db());
  if (!settings.available || revision !== settings.revision)
    throw new Problem(
      "Shop details changed or unavailable. Read shop_details again.",
    );
  const checked = await checkDetails(input);
  if (!checked.values)
    return { valid: false as const, invalidFields: checked.fields ?? [] };
  const changes = fields
    .filter((name) => settings.current[name] !== checked.values[name])
    .map((name) => ({
      name,
      from: settings.current[name],
      to: checked.values[name],
    }));
  const blocked = changes.filter(
    ({ name }) =>
      settings.locked && locked.some((key) => name === "seller." + key),
  );
  return {
    valid: !blocked.length,
    revision,
    values: checked.values,
    changes,
    lockedFields: blocked.map((row) => row.name),
  };
}
export const adminTools = [
  tool(
    "shop_details",
    "Read current shop, legal and tax details, invoice locks and paginated change history.",
    { page },
    "read",
    async ({ page }) => {
      const { past, locked: fixed, ...settings } = await readSettings(db());
      return {
        ...settings,
        delivery: (await savedDelivery()) ?? deliveryDefaults,
        lockedFields: fixed ? locked.map((key) => "seller." + key) : [],
        history: past.slice((page - 1) * 20, page * 20),
        nextPage: past.length > page * 20 ? page + 1 : null,
      };
    },
  ),
  tool(
    "shop_settings",
    "Read opening hours (minutes after midnight, extra days off), order time limits in opening hours, margin limits in percent, payment methods, email texts and the discount for quotable feedback, each with the revision needed to save it.",
    {},
    "read",
    async () => {
      const [values, changes] = await Promise.all([
        readPreferences(db()),
        preferenceHistory(db()),
      ]);
      return {
        settings: preferenceKeys.map((key) => ({
          key,
          value: values[key],
          revision: revisionOf(changes, key),
        })),
        history: changes.slice(0, 20),
      };
    },
  ),
  tool(
    "save_shop_setting",
    "Replace one whole setting from shop_settings after administrator review. Payment methods, opening hours and email texts affect customers right away.",
    {
      key: z.enum([
        "hours",
        "limits",
        "margin",
        "payments",
        "mails",
        "replies",
        "reward",
      ]),
      value: z.union([record, z.array(record).max(20)]),
      revision: z.int().min(0),
    },
    "review",
    async (a) => {
      const result = await savePreferenceAction(a.key, a.value, a.revision);
      if (result !== "saved")
        throw new Problem(
          result === "invalid"
            ? "Invalid value. Read shop_settings for its form."
            : "The setting changed or could not be saved. Read shop_settings again.",
        );
      return { saved: true };
    },
  ),
  tool(
    "save_delivery_settings",
    "Replace Slovak shipping prices in euro cents and all free pickup locations after administrator review.",
    {
      packeta: z.int().min(0).max(99999),
      dpd: z.int().min(0).max(99999),
      cod: z.int().min(0).max(99999),
      locations: z
        .array(
          z
            .string()
            .trim()
            .min(1)
            .max(160)
            .regex(/^[^\r\n]+$/),
        )
        .min(1)
        .max(50),
    },
    "review",
    async (a) => {
      const data = new FormData();
      for (const key of ["packeta", "dpd", "cod"] as const)
        data.set(key, (a[key] / 100).toFixed(2));
      data.set("locations", a.locations.join("\n"));
      if ((await saveDelivery("", data)) !== "saved")
        throw new Problem("Check delivery prices and pickup locations.");
      return { saved: true };
    },
  ),
  tool(
    "check_shop_details",
    "Validate a complete shop_details record and show normalized changes without saving.",
    { values, revision },
    "read",
    async (a) => validateSettings(a.values, a.revision),
  ),
  tool(
    "save_shop_details",
    "Save validated shop details. An administrator must type the confirmation word in Pixea.",
    { values, revision },
    "review",
    async (a, c) => saveDetails(a.values, a.revision, c.confirmation ?? ""),
    {
      review: async (a) => {
        const result = await validateSettings(a.values, a.revision);
        if (!result.valid || !result.changes?.length)
          throw new Problem(
            "No permitted changes. Run check_shop_details first.",
          );
        return { revision: a.revision, changes: result.changes };
      },
    },
  ),
  tool(
    "changelog",
    "Read the current Pixea version and what changed in each section.",
    {},
    "read",
    async () => ({ version, releases: visibleReleases(true) }),
  ),
  tool(
    "shop_capabilities",
    "Check integration availability before requesting live operations. Order and permission checks still apply.",
    {},
    "read",
    async () => ({
      environment: process.env.PIXEA_ENVIRONMENT,
      invoices: invoicing(process.env),
      bankMatching:
        process.env.PIXEA_ENVIRONMENT === "production" &&
        process.env.PIXEA_FIO_MODE === "match" &&
        !!process.env.PIXEA_IBAN,
      supportInbox: inboxEnabled(),
      outboundMail:
        process.env.PIXEA_ENVIRONMENT === "production" &&
        !!process.env.AUTH_RESEND_KEY,
      rewardPolicy: rewardTestsEnabled(),
      modelDrafting: !!process.env.GOOGLE_GENERATIVE_AI_API_KEY,
      agentDrafting:
        "Use product_draft_schema to draft and validate values in the connected client. Save separately with save_product.",
    }),
  ),
  tool(
    "product_draft_schema",
    "Get the product editor schema or validate an agent draft without saving or calling an external model.",
    { values: record.optional() },
    "read",
    async (a) => {
      if (!a.values)
        return {
          schema: z.toJSONSchema(productSchema, {
            io: "input",
            unrepresentable: "any",
          }),
        };
      const result = parseProduct(JSON.stringify(a.values));
      return result.ok
        ? { valid: true, values: result.product }
        : { valid: false, issue: result.issue };
    },
  ),
  tool(
    "accounting_versions",
    "Browse archived editions for a month. Use the revision in accounting_month.",
    { period, page },
    "read",
    async (a, c) => {
      const versions = await editions(db(), a.period);
      return {
        period: a.period,
        versions: versions.slice((a.page - 1) * 40, a.page * 40).map((row) => ({
          ...row,
          download: exportResult(c.origin, a.period, row).download,
        })),
        nextPage: versions.length > a.page * 40 ? a.page + 1 : null,
      };
    },
  ),
  tool(
    "order_documents",
    "Review invoice history, printable PDFs, delivery reports, correction targets, eligible refunds and draft status.",
    order,
    "read",
    async (a, c) => orderDocuments(await current(a.orderId), c.origin, true),
  ),
  tool(
    "photo_inventory",
    "Inspect storage, retention and orphan counts with optional cursor.",
    { cursor: z.string().max(4096).optional() },
    "read",
    (a) => photoInventory(a.cursor),
  ),
  tool(
    "pending_orders",
    reads.pending_orders.description,
    reads.pending_orders.inputSchema.shape,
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
    reads.order_history.description,
    reads.order_history.inputSchema.shape,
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
      const { now, sources, postponed, limits, calendar } = await checks(
        c.locale,
      );
      const rows = groupAttention(
        sources,
        a.reason || "",
        a.hours,
        now,
        calendar,
      );
      return {
        limits,
        items: rows
          .slice((a.page - 1) * 40, a.page * 40)
          .map((items) =>
            items.map((item) => ({ ...item, key: attentionKey(item) })),
          ),
        count: rows.length,
        postponed: postponed.map((item) => ({
          ...item,
          key: attentionKey(item),
        })),
      };
    },
  ),
  tool(
    "postpone_problems",
    "Put problems off until the shop opens tomorrow, or bring them back. Use the keys from attention.",
    {
      keys: z.array(z.string().min(1).max(300)).min(1).max(40),
      on: z.boolean(),
    },
    "edit",
    async (a) => ({ saved: await postponeProblems(a.keys, a.on) }),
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
    "Advance the job or send a note at its current stage. Use the latest revision. This leaves replies unread. Use resolve_replies separately.",
    {
      ...versioned,
      status: z.enum(sequence),
      note: z.string().max(2000).optional(),
    },
    "review",
    (a, c) =>
      advanceJob(a.orderId, a.revision, a.status, a.note ?? "", {
        messageId: c.operationId,
      }),
    confirm,
  ),
  tool(
    "production_queue",
    "Orders in production with each item's state (waiting, printing, done), copies, holds and spoiled prints. Downloads contain the corrected photos if the customer sent any.",
    { page },
    "read",
    async ({ page }, c) => {
      const size = 20;
      // Nothing finished counts as recent here, only what is still open.
      const all = await printQueue(db(), Date.now());
      return {
        orders: all.slice((page - 1) * size, page * size).map((o) => ({
          orderId: o.id,
          reference: o.reference,
          status: o.status,
          revision: o.revision,
          since: o.since,
          hold: o.hold ?? null,
          corrected: o.corrected,
          misprints: o.misprints,
          items: o.jobs.map(({ itemId, line, state, finished }) => ({
            itemId,
            state,
            finished,
            product: line.name[c.locale],
            options: line.options[c.locale],
            dimensions: line.item.size.dimensions,
            quantity: line.quantity,
            comment: line.item.comment,
            photos: line.item.files.items.length,
            download:
              c.origin + archiveUrl([{ orderId: o.id, itemId }], c.locale),
          })),
        })),
        nextPage: all.length > page * size ? page + 1 : null,
      };
    },
  ),
  tool(
    "dispatch_queue",
    "Orders ready to pack, packed and on their way, with the delivery method, parcel number, payment due and anything that keeps them back.",
    {},
    "read",
    async () => {
      const queue = await dispatchQueue(db());
      const view = ({ order: o, ...parcel }: Parcel) => ({
        orderId: o.id,
        reference: o.reference,
        status: o.status,
        since: parcel.since,
        packed: parcel.packed,
        tracking: parcel.tracking,
        blocked: parcel.blocked ?? null,
        delivery: o.snapshot.checkout.delivery,
        destination: o.snapshot.destination,
        recipient: o.recipient ?? null,
        payment: o.snapshot.checkout.payment,
        paid: o.paid,
        totalCents: o.total,
      });
      return {
        toPack: queue.toPack.map(view),
        packed: queue.packed.map(view),
        onTheWay: queue.away.map(view),
        onTheWayTotal: queue.awayTotal,
      };
    },
  ),
  tool(
    "stock_report",
    "Materials with what is left since the last count, what accepted orders still need, weekly use, how long it lasts and how much to order, plus the latest counts and deliveries.",
    {},
    "read",
    async () => ({
      materials: await stockReport(db()),
      history: await stockHistory(db()),
    }),
  ),
  tool(
    "change_stock",
    "Record a stock count, add a delivery, mark materials as ordered (zero takes it back) or save a supplier with its delivery time and package size. Use names and units exactly as stock_report gives them, and a new request id for each count or delivery.",
    { change: record },
    "review",
    async (a) => {
      const change = stockChange.safeParse(a.change);
      if (!change.success)
        throw new Problem("Invalid change: " + z.prettifyError(change.error));
      const known = new Set((await stockReport(db())).map(materialKey));
      const items = "items" in change.data ? change.data.items : [change.data];
      if (!items.every((item) => known.has(materialKey(item))))
        throw new Problem("Unknown material. Read stock_report first.");
      return { saved: await changeStockAction(change.data) };
    },
  ),
  tool(
    "update_dispatch",
    "Mark an order as packed (optionally with a parcel number), unpack it, hand a packed order over to the carrier, or mark it delivered. Handing over and delivery email the customer right away. Check dispatch_queue first: an unpaid transfer is not refused.",
    {
      ...order,
      operation: z.enum(["pack", "unpack", "hand_over", "delivered"]),
      tracking: z.string().max(40).optional().describe("For pack"),
    },
    "review",
    async ({ orderId, operation, tracking }) => {
      if (operation === "pack") return packOrder(orderId, tracking);
      if (operation === "unpack") return unpackOrder(orderId);
      if (operation === "delivered") return markDelivered(orderId, false);
      return (await handOver([orderId], false)) === 1;
    },
    confirm,
  ),
  tool(
    "update_production",
    "Start, finish or reopen an item in production, report a spoiled print, mark it reprinted, or move a fully printed order on. Finishing the last item marks the order ready for dispatch and emails the customer right away.",
    {
      ...order,
      operation: z.enum([
        "start",
        "finish",
        "reopen",
        "report_misprint",
        "reprinted",
        "move",
      ]),
      itemId: id.optional().describe("For start, finish, reopen and report"),
      misprintId: id.optional().describe("For reprinted"),
      photoId: id.optional().describe("One photo of the item. All if omitted"),
      copies: z.number().int().min(1).max(999).optional(),
      reason: z.string().max(200).optional(),
    },
    "review",
    async (a, c) => {
      const { orderId } = a;
      if (a.operation === "move") return movePrinted(orderId, false);
      if (a.operation === "reprinted") {
        const known = (await printOrder(db(), orderId))?.misprints;
        if (!a.misprintId || !known?.some((m) => m.id === a.misprintId))
          return false;
        return finishReprint(a.misprintId, false);
      }
      if (!a.itemId) return false;
      const key = { orderId, itemId: a.itemId };
      if (a.operation === "finish") return finishPrinting(key, false);
      if (a.operation === "reopen") return reopenPrinting(key);
      if (a.operation === "report_misprint")
        return reportSpoiled({
          ...key,
          photo: a.photoId ?? null,
          copies: a.copies ?? 1,
          reason: a.reason ?? "",
        });
      const started = await startPrinting([key], c.locale);
      if ("error" in started)
        throw new Problem("Could not start: " + started.error);
      return { download: c.origin + started.url };
    },
    confirm,
  ),
  tool(
    "cancel_order",
    "Cancel an unpaid new job with an optional message.",
    { ...versioned, message: optional },
    "review",
    (a) => cancelJob(a.orderId, a.revision, a.message ?? ""),
    confirm,
  ),
  tool(
    "set_photo_hold",
    "Keep photos available or release a retention hold.",
    { ...order, hold: z.boolean() },
    "review",
    (a) => setHold(a.orderId, !a.hold),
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
      if (!(await resolveThrough(a.orderId, a.latest))) return false;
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
    async (a) => resolveInbound(a.reference),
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
    async (a, c) => send({ ...a, nonce: required(c.operationId) }),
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
    "team_note",
    "Read the note only the team sees on an order or a customer account.",
    { subject: noteSubject },
    "read",
    async (a) => ({ note: (await readNote(db(), a.subject)) ?? null }),
  ),
  tool(
    "save_team_note",
    "Replace the team note on an order or a customer account. Pass changedAt from team_note as seen, or 0 for a first note.",
    {
      subject: noteSubject,
      body: z.string().max(4000),
      seen: z.int().min(0),
    },
    "edit",
    async (a) => ({ changedAt: await saveNote(a.subject, a.body, a.seen) }),
  ),
  tool(
    "search_shop",
    "Search recent orders, accounts, messages and products at once by name, email, phone, order number or words in a message. Accents don't matter.",
    { query: z.string().min(2).max(254) },
    "read",
    (a) => staffSearch(db(), a.query, "sk", inboxEnabled()),
  ),
  tool(
    "feedback_report",
    "What customers praise and criticise by topic and product, criticism nobody answered, published quotes with the revision to hide them, and what feedback discounts bring and cost since a date.",
    { since: z.iso.date().default("2020-01-01") },
    "read",
    async (a) => {
      const entries = await feedbackEntries(db(), a.since);
      const { unanswered, ...summary } = summarize(entries);
      return {
        ...summary,
        unanswered: unanswered.map(({ orderId, reference, response }) => ({
          orderId,
          reference,
          response,
        })),
        published: entries
          .filter(({ state }) => state === "published")
          .map(({ orderId, revision, language, excerpt }) => ({
            orderId,
            revision,
            language,
            excerpt,
          })),
        delivered: await deliveredSince(db(), a.since),
        rewards: await rewardResult(db(), a.since),
      };
    },
  ),
  tool(
    "label_feedback",
    "Correct what a response praises or criticises. Replaces all its topics.",
    {
      ...order,
      labels: z
        .array(
          z.object({
            topic: z.enum(topics),
            mood: z.enum(["praise", "criticism"]),
          }),
        )
        .max(topics.length),
    },
    "edit",
    async (a) => ({ saved: await labelFeedback(a.orderId, a.labels) }),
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
      (await orderDocuments(await current(a.orderId), c.origin, true)).invoices,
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
    async (a, c) =>
      a.operation === "resend"
        ? resend(a.orderId, a.id, required(c.operationId))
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
    "payments",
    "Transfers waiting for an order, unpaid orders, the total owed and the latest bank movements.",
    {},
    "read",
    async () => paymentOverview(db()),
  ),
  tool(
    "remind_payment",
    "Email a customer who chose a bank transfer and has not paid. At most once in three days.",
    { orderId: id },
    "review",
    async (a) => ({ result: await remindPayment(a.orderId) }),
    { review: async (a) => reminderFor(db(), a.orderId, Date.now()) },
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
    async (a, c) => {
      const edition = await exportEdition(a.period, a.revision);
      return edition
        ? exportResult(c.origin, a.period, edition)
        : { error: "changed" };
    },
  ),
  tool(
    "mark_month_sent",
    "Note which reviewed version of a month the accountant has. Without a revision the note is removed. Sends nothing.",
    { period, revision: id.optional() },
    "edit",
    async (a) => ({ saved: await sendEdition(a.period, a.revision ?? null) }),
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
    "List accounts or inspect a specific user with roles, MCP beta membership, studio, agreed prices, orders, what they paid and still owe.",
    { userId: id.optional(), page, search: optional },
    "read",
    async (a) => {
      if (a.userId)
        return {
          profile: await getUser(a.userId),
          summary: await customerDetail(db(), a.userId),
          studio: await getDb().query.photographers.findFirst({
            columns: { logo: false },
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
            `SELECT id,name,email,roles,updated,${mcpMember} AS mcpBeta FROM user WHERE instr(lower(coalesce(name,'')||' '||coalesce(email,'')),lower(?))>0 ORDER BY created DESC,id LIMIT 40 OFFSET ?`,
          )
          .bind(q, (a.page - 1) * 40)
          .all<{ roles: string | null; mcpBeta: number }>()
      ).results.map(({ roles, mcpBeta, ...account }) => ({
        mcpBeta: Boolean(mcpBeta),
        ...account,
        roles: assignedRoles(roles ? JSON.parse(roles) : null),
      }));
    },
  ),
  tool(
    "add_customer",
    "Create an account for a customer who orders by phone or in person. Sends nothing.",
    {
      name: z.string().trim().min(1).max(160),
      email: z.string().trim().max(254),
      phone: z.string().trim().max(32).default(""),
    },
    "review",
    async (a) => {
      const result = await addCustomer(a);
      return typeof result === "object" ? result : { error: result };
    },
  ),
  tool(
    "save_user",
    "Edit an account. Pass updated and the complete roles list including customer. Admin, photographer and mcpBeta require a verified email. Set mcpBeta to invite or remove an account. Removal revokes production connections. Omit to keep membership. Removing photographer permanently revokes shared gallery links.",
    {
      userId: id,
      updated: id,
      roles: z.array(z.enum(accountRoles)).min(1).max(accountRoles.length),
      mcpBeta: z.boolean().optional(),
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
      const data = form({ ...u, ...u.address, ...a, id: u.id });
      if (a.mcpBeta === undefined) data.delete("mcpBeta");
      data.delete("roles");
      a.roles.forEach((role) => data.append("roles", role));
      return saveUserAction(null, data);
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
    async (a, c) => {
      const result = await saveProduct(
        null,
        form({
          ...a,
          id: a.id ?? "",
          values: JSON.stringify(a.values),
          materialRules: JSON.stringify(a.materialRules),
        }),
      );
      return "url" in result
        ? { id: result.id, url: c.origin + result.url }
        : result;
    },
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
    "arrange_products",
    "Set the order customers see products in. Pass every product id in the new order.",
    { productIds: z.array(id).min(1).max(500) },
    "edit",
    async (a) => ({ saved: await arrangeProducts(a.productIds) }),
  ),
  tool(
    "show_product",
    "Show a product to customers or hide it. Pass updated from the product. Returns saved, stale, or what is missing before it can be shown.",
    { productId: id, updated: id, visible: z.boolean() },
    "review",
    async (a) => ({
      result: await showProduct(a.productId, a.updated, a.visible),
    }),
    { review: async (a) => getProduct(a.productId) },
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
