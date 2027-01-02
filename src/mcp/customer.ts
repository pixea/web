import { studioAccess } from "../db/permissions.ts";
import { currentShipping } from "@/shop/current-shipping";
import { deliveryDraft, exchangeDraft, favourites } from "./drafts";
import { orderDocuments } from "./documents";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { auth } from "@/auth";
import getDb from "@/db";
import { users } from "@/db/schema";
import { readCart } from "@/db/cart";
import { cropSchema, copyCountSchema, orderItemSchema } from "@/db/validation";
import { activeProducts, editorView, printOptions } from "@/shop/cart/editor";
import * as editor from "@/shop/cart/actions";
import {
  batchCopiesAction,
  mixSizesAction,
  undoPrintAction,
} from "@/shop/cart/mix";
import { saveNote, confirmSettings, suggest } from "@/shop/cart/instructions";
import { orderPlan } from "@/shop/instructions/plan";
import { requestLimit } from "@/shop/instructions/check";
import { draftOf, planned, ranges, scope } from "@/shop/request";
import { saveAccount } from "@/shop/account";
import { acceptCheckout, recoverOrder } from "@/shop/checkout";
import { printSelection } from "@/studios/print";
import { sendSelection } from "@/studios/send";
import { reply } from "@/shop/reply";
import { sendInquiry } from "@/shop/inquiry";
import { reads, estimate, methods, pickup } from "./reads";
import { quoteCart, personalOrder, buyer, digest } from "@/shop/orders";
import { shippingQuote, merchant } from "@/shop/delivery";
import { billing } from "@/shop/invoices/model";
import { getShop } from "@/db/shop";
import { addressLine, fill } from "@/lib/shop-details";
import { policyPage, termsVersion } from "@/lib/policies";
import { policies } from "@/lib/shop-content";
import { conversation } from "@/shop/conversation";
import { repeatExpired } from "@/shop/reorder";
import { readPreferences } from "@/shop/settings/preferences";
import { saveResponse, consentVersion } from "@/shop/rewards";
import { productImage, productLink } from "@/lib/catalog";
import { getPathname } from "@/i18n/routing";
import { startingPrice } from "@/utils/pricing";
import { credited } from "@/shop/invoices/ledger";
import { feedbackStatus, withdraw } from "@/shop/feedback";
import { enabled, requests, previewSnapshot } from "@/shop/corrections/records";
import { reviewCorrection } from "@/shop/corrections/actions";
import { draft } from "@/shop/corrections/compare";
import { clientMay, selectPhotos, splitDelivery } from "@/studios/delivery";
import { originals, sharedGallery } from "@/studios/server";
import en from "../../content/en.json";
import sk from "../../content/sk.json";
import { db } from "./oauth";
import { upload, attachment } from "./upload";
import {
  card,
  address,
  form,
  id,
  page,
  revision,
  text,
  tool,
  required,
  Problem,
  type Context,
} from "./tools";

const dimensions = z.array(z.number().positive()).length(2);
const product = { productId: id };
const item = { itemId: id, ...product, cartId: id };
const order = { orderId: id };
const configuration = orderItemSchema.shape.configuration;
const choice = {
  delivery: z.enum(["courier", "zbox", "personal"]),
  payment: z.enum(["collection", "transfer"]),
  point: id.optional(),
};
const details = z.object({
  ...choice,
  recipient: id.optional(),
  unpriced: z
    .boolean()
    .optional()
    .describe("A photographer's parcel for their client, no prices inside."),
  email: z.email(),
  phone: id,
  address: address.optional(),
  billing: billing.optional(),
});
const batch = z
  .object({
    ok: z.literal(true),
    delta: z.int(),
    total: revision,
    previousPrints: revision,
    prints: revision,
    before: revision,
  })
  .optional();
const accountField = z.string().max(254).optional();
const who = async () =>
  required((await auth())?.user, "Connect a signed-in Pixea account.");
async function cartView(c: Context) {
  const cart = await readCart();
  if (!cart) return { items: [] };
  const q = await quoteCart(cart);
  const draft =
    draftOf(cart.content) ??
    cart.content.items?.findLast((i) => !planned(cart.content, i.id));
  const numbered = scope(cart.content);
  const added = draft && scope(cart.content, draft.id);
  return {
    cartId: cart.content.id,
    saved: cart.content.saved,
    items: cart.content.items?.map((i) => ({
      itemId: i.id,
      productId: i.productId,
      size: i.size,
      photos: i.files?.items.length,
      needsConfirmation: i.needsConfirmation,
      total: q?.lines.find((l) => l.item.id === i.id)?.cents,
    })),
    fileNumbers: {
      described: ranges(numbered?.numbers ?? []),
      new: added && {
        itemId: draft.id,
        numbers: ranges(added.numbers),
      },
    },
    revision: q?.revision,
    subtotal: q?.subtotal,
    currency: "EUR",
    web: c.origin + "/en/order?bag=1",
    undoId: cart.content.undo?.id,
  };
}
async function checkout(
  a: { details: z.infer<typeof details>; revision: string },
  c: Context,
) {
  const cart = required(await readCart());
  const q = required(
    await quoteCart(cart),
    "Complete all print settings first.",
  );
  if (
    q.revision !== a.revision ||
    cart.content.items?.some((i) => i.needsConfirmation)
  )
    throw new Problem("Cart changed or settings need confirmation.");
  const cfg = required(await currentShipping(), "Checkout unavailable.");
  const fees = required(
    shippingQuote(cfg, a.details),
    "Check delivery, payment, email and phone.",
  );
  const user = (await auth())?.user;
  if (user && user.email?.toLowerCase() !== fees.checkout.email)
    throw new Problem("Use the email of your connected account.");
  const terms = required(await termsVersion(c.locale));
  return {
    revision: q.revision,
    reviewedShipping: digest([cfg, merchant()]),
    terms,
    termsUrl: c.origin + "/en/terms",
    privacyUrl: c.origin + "/en/privacy",
    lines: q.lines.map((l) => ({
      name: l.name[c.locale],
      quantity: l.quantity,
      size: l.item.size,
      options: l.options[c.locale],
      comment: l.item.comment,
      cents: l.cents,
      files: l.item.files.items.map((f) => ({
        name: f.name,
        pieces: f.pieces,
        crop: f.crop,
      })),
    })),
    subtotal: q.subtotal,
    ...fees,
    total: q.subtotal + fees.deliveryFee + fees.paymentFee,
    currency: "EUR",
  };
}
function correctionInput(proposal: Record<string, unknown>) {
  // Only opaque photo handles from correction_draft ever cross this boundary.
  return JSON.parse(
    JSON.stringify(proposal).replaceAll('"photoHandle":', '"s3Key":'),
  ) as ReturnType<typeof draft>;
}
const clientDraft = (data: unknown) =>
  JSON.parse(JSON.stringify(data).replaceAll('"s3Key":', '"photoHandle":'));
const correction = {
  ...order,
  requestId: id,
  proposal: z.record(z.string(), z.unknown()),
  answers: z.array(z.string().max(1000)),
};
const reviewChanges = async (a: z.infer<z.ZodObject<typeof correction>>) =>
  reviewCorrection(
    a.orderId,
    a.requestId,
    correctionInput(a.proposal),
    a.answers,
  );
export const customerTools = [
  tool(
    "list_products",
    reads.list_products.description,
    reads.list_products.inputSchema.shape,
    "read",
    async ({ page, locale }, c) => {
      const language = locale ?? c.locale;
      const rows = await activeProducts(language);
      return {
        products: rows.slice((page - 1) * 25, page * 25).map((p) => ({
          ...printOptions(p),
          label: p.name[language],
          description: p.description[language],
          image: productImage(p.image),
          startingPriceEUR: startingPrice(p),
          url:
            c.origin +
            getPathname({
              locale: language,
              href: productLink(p.slug[language]),
            }),
          productId: p.id,
          slug: p.slug[language],
          updated: p.updated,
        })),
        nextPage: rows.length > page * 25 ? page + 1 : null,
      };
    },
    card,
  ),
  tool(
    "shop_information",
    reads.shop_information.description + " Optional policy text.",
    {
      ...reads.shop_information.inputSchema.shape,
      policy: z.enum(policies).optional(),
    },
    "read",
    async (a, c) => {
      const cfg = await currentShipping();
      const shop = await getShop();
      const locale = a.locale ?? c.locale;
      const policy =
        a.policy && (await policyPage(a.policy, locale))
          ? { en, sk }[locale][a.policy]
          : undefined;
      return {
        support: { email: shop.email, phone: shop.phone },
        seller: shop.seller,
        shopAddress: addressLine(shop.shop),
        checkout: !!cfg && !!(await termsVersion(locale)),
        methods: methods(cfg),
        currency: "EUR",
        courier: cfg?.courier,
        personal: cfg?.personal,
        locations: cfg?.locations,
        recipientRequired: cfg?.recipientRequired,
        zbox: cfg?.zbox,
        transfer: cfg?.transfer,
        policy: policy && {
          ...policy,
          markdown: fill(policy.markdown, shop, locale),
        },
        web: c.origin + "/en",
      };
    },
  ),
  tool(
    "find_pickup_points",
    reads.find_pickup_points.description,
    reads.find_pickup_points.inputSchema.shape,
    "read",
    async (a) => {
      const result = pickup(await currentShipping(), a);
      // Preserve the deployed array response for page-based clients.
      return a.offset === undefined ? (result?.points ?? []) : required(result);
    },
  ),
  tool(
    "quote_prints",
    reads.quote_prints.description,
    reads.quote_prints.inputSchema.shape,
    "read",
    async (a, c) => {
      const locale = a.locale ?? c.locale;
      const q = estimate(
        await activeProducts(locale),
        locale,
        a,
        await currentShipping(),
      );
      if (!q.quote) throw new Problem(q.error);
      return {
        label: q.label,
        set: q.set,
        total: q.quote.cents,
        ...q.quote,
        quoteInput: a,
      };
    },
    card,
  ),
  tool(
    "upload_photo",
    "Add a photo to a new or existing print line. Omit file to open the protected Pixea uploader.",
    { ...product, itemId: id.optional(), file: attachment.optional() },
    "edit",
    async (a, c) =>
      upload(
        c,
        {
          kind: "cart",
          productId: a.productId,
          itemId: a.itemId ?? crypto.randomUUID(),
        },
        a.file,
      ),
    { attachment: true },
  ),
  tool(
    "cart",
    "Read the current web cart, item IDs, subtotal, saved timestamp and checkout revision.",
    {},
    "read",
    async (_, c) => cartView(c),
    card,
  ),
  tool(
    "print_item",
    "Read a print line, protected download links, crop, metadata and price.",
    { itemId: id },
    "read",
    async (a, c) => {
      const cart = required(await readCart());
      const line = required(cart.content.items?.find((i) => i.id === a.itemId));
      const view = await editorView(
        cart.content,
        required(
          (await activeProducts(c.locale)).find((p) => p.id === line.productId),
        ),
        line,
      );
      return {
        ...view,
        originals: view.item.files.items.map((file) => ({
          photoId: file.id,
          download:
            c.origin +
            "/api/s3/download?" +
            new URLSearchParams({ item: a.itemId, photo: file.id! }),
        })),
      };
    },
  ),
  tool(
    "set_size",
    "Set print width and height in millimetres.",
    { ...item, dimensions },
    "edit",
    async (a) =>
      editor.saveCartItemSizeAction(
        a.itemId,
        a.productId,
        { dimensions: [a.dimensions[0], a.dimensions[1]] },
        a.cartId,
      ),
  ),
  tool(
    "set_option",
    "Choose a product option or text.",
    { ...item, option: configuration.element },
    "edit",
    async (a) =>
      editor.saveCartItemConfigurationAction(
        a.itemId,
        a.productId,
        a.option,
        a.cartId,
      ),
  ),
  tool(
    "set_copies",
    "Set a photo or set quantity.",
    { ...item, photoId: id.optional(), copies: copyCountSchema },
    "edit",
    async (a) =>
      editor.savePiecesAction(
        a.itemId,
        a.productId,
        a.copies,
        a.photoId,
        a.cartId,
      ),
  ),
  tool(
    "set_crop",
    "Adjust the crop focus in percentages.",
    { ...item, photoId: id, saved: id, crop: cropSchema },
    "edit",
    async (a) =>
      editor.saveCropAction(
        a.itemId,
        a.productId,
        a.cartId,
        a.saved,
        a.photoId,
        a.crop,
      ),
  ),
  tool(
    "switch_product",
    "Change product on an existing print line.",
    { ...item, nextProductId: id },
    "edit",
    async (a) =>
      editor.switchProductAction(
        a.itemId,
        a.productId,
        a.nextProductId,
        a.cartId,
      ),
  ),
  tool(
    "remove_photo",
    "Remove a photo from the cart.",
    { ...item, photoId: id },
    "edit",
    async (a) =>
      editor.removeFileFromCartItemAction(
        a.itemId,
        a.productId,
        a.photoId,
        a.cartId,
      ),
  ),
  tool(
    "remove_item",
    "Remove the reviewed print line.",
    { itemId: id },
    "review",
    async (a, c) => {
      await editor.removeCartItemAction(a.itemId);
      return cartView(c);
    },
    { review: async (a, c) => ({ ...a, cart: await cartView(c) }) },
  ),
  tool(
    "mix_sizes",
    "Move or copy selected photos to another size. Repeat with the approved estimate to apply.",
    {
      itemId: id,
      saved: id,
      photos: z.array(id).min(1),
      size: orderItemSchema.shape.size,
      mode: z.enum(["move", "extra"]),
      confirmed: batch,
    },
    "edit",
    async (a) =>
      mixSizesAction(
        {
          id: a.itemId,
          photos: a.photos,
          saved: a.saved,
          size: a.size,
          mode: a.mode,
        },
        a.confirmed,
      ),
  ),
  tool(
    "batch_copies",
    "Quote copies for the whole item, repeat with confirmed quote to save.",
    { itemId: id, saved: id, copies: copyCountSchema, confirmed: batch },
    "edit",
    async (a) => batchCopiesAction(a.itemId, a.saved, a.copies, a.confirmed),
  ),
  tool(
    "undo_print",
    "Undo the last batch operation with the current undoId.",
    { undoId: id },
    "edit",
    async (a, c) => {
      await undoPrintAction(a.undoId);
      return cartView(c);
    },
  ),
  tool(
    "print_instructions",
    "Preview what the numbered files in the cart become. One order can hold several items. Pass itemId for new files, or leave it out to change the order described so far. Files left out are not printed. Pass the approved confirmation from the preview to apply.",
    {
      itemId: id.optional(),
      saved: id,
      request: z.string().trim().min(1).max(requestLimit),
      order: orderPlan,
      confirmation: id.optional(),
    },
    "edit",
    async (a) => {
      const result = await suggest(
        {
          draft: a.itemId,
          saved: a.saved,
          text: a.request,
          order: a.order,
        },
        a.confirmation ? { token: a.confirmation } : undefined,
      );
      if ("error" in result)
        throw new Problem(
          result.error === "changed"
            ? "The cart or price changed. Preview again."
            : "Use listed products, sizes and options, and file numbers from cart.",
        );
      const { token, ...preview } = result;
      return { ...preview, confirmation: token };
    },
  ),
  tool(
    "print_note",
    "Save a note for the printer.",
    {
      cartId: id,
      itemId: id,
      previous: z.string(),
      note: z.string().max(3000),
    },
    "edit",
    async (a) => saveNote(a.cartId, a.itemId, a.previous, a.note),
  ),
  tool(
    "confirm_settings",
    "Confirm reviewed item settings and price in cents.",
    { itemId: id, saved: id, cents: revision },
    "edit",
    async (a, c) => {
      await confirmSettings(a.itemId, a.saved, a.cents);
      return cartView(c);
    },
  ),
  tool(
    "checkout_draft",
    "Read a partial delivery form shared with this connection. Checkout always needs a fresh review.",
    { cartId: z.uuid() },
    "read",
    async (a, c) => exchangeDraft(c.grant, { kind: "checkout", ...a }),
  ),
  tool(
    "save_checkout_draft",
    "Save a partial delivery form for up to 24 hours. Use Load in the web checkout. Pass null to clear. Does not place an order.",
    { cartId: z.uuid(), draft: deliveryDraft.nullable() },
    "edit",
    async (a, c) =>
      exchangeDraft(c.grant, { kind: "checkout", cartId: a.cartId }, a.draft),
  ),
  tool(
    "checkout",
    "Review the exact order. The buyer must approve terms and submit in Pixea. Never claim placement until review_status returns an order ID.",
    { revision: id, details },
    "review",
    async (a, c) => {
      const q = await checkout(a, c);
      const r = await acceptCheckout(
        c.locale,
        q.checkout,
        q.revision,
        q.reviewedShipping,
        q.terms,
      );
      return "id" in r
        ? { ...r, receipt: c.origin + "/en/receipt/" + r.id }
        : r;
    },
    { review: checkout },
  ),
  tool(
    "recover_order",
    "Recover an order after a lost response by checkout revision.",
    { revision: id },
    "read",
    async (a) => recoverOrder(a.revision),
  ),
  tool(
    "my_orders",
    "List your own accepted orders.",
    { page },
    "read",
    async (a) => {
      const { owner, user } = required(await buyer());
      return {
        orders: (
          await db()
            .prepare(
              'SELECT id,reference,total,status,paid,cancelledAt,created FROM "order" WHERE snapshot IS NOT NULL AND (owner=? OR (userId IS NULL AND email=?)) ORDER BY created DESC LIMIT 20 OFFSET ?',
            )
            .bind(owner, user?.email?.toLowerCase() ?? null, (a.page - 1) * 20)
            .all()
        ).results,
      };
    },
    card,
  ),
  tool(
    "receipt",
    "View a personal receipt, payment, status and conversation.",
    order,
    "read",
    async (a, c) => {
      const o = required(await personalOrder(a.orderId));
      const viewer = (await auth())?.user;
      const adjusted = !o.paid && (await credited(db(), o.id));
      return {
        id: o.id,
        feedback:
          viewer?.verified &&
          viewer.id &&
          !o.cancelledAt &&
          o.status === "delivered"
            ? await feedbackStatus(db(), o.id, viewer.id)
            : undefined,
        adjusted,
        paymentQrAt:
          !o.cancelledAt &&
          !o.paid &&
          !adjusted &&
          o.snapshot.bank &&
          o.snapshot.checkout.payment === "transfer"
            ? c.origin + "/en/receipt/" + o.id
            : undefined,
        photoExpires: o.photoExpires,
        photoHold: o.photoHold,
        status: o.status,
        total: o.total,
        paid: o.paid,
        cancelledAt: o.cancelledAt,
        reference: o.reference,
        snapshot: o.snapshot,
        invoices: viewer?.verified
          ? (await orderDocuments(o, c.origin, false)).invoices
          : [],
        settledCents: o.settledCents,
        messages: viewer?.verified ? await conversation(o.id) : [],
        url: c.origin + "/en/receipt/" + o.id,
      };
    },
  ),
  tool(
    "reply_to_shop",
    "Reply privately to an order conversation.",
    { ...order, message: text },
    "review",
    async (a, c) =>
      reply(a.orderId, { nonce: required(c.operationId) }, form(a)),
  ),
  tool(
    "reorder",
    "Repeat settings from an expired order and upload fresh originals.",
    order,
    "edit",
    async (a) => repeatExpired(a.orderId),
  ),
  tool(
    "feedback",
    "Submit feedback on a delivered order. Anonymous publication requires explicit opt-in.",
    { ...order, response: text, publish: z.boolean().default(false) },
    "review",
    async (a) => {
      const u = await who(),
        o = required(await personalOrder(a.orderId));
      if (o.status !== "delivered" || o.cancelledAt) return false;
      return saveResponse(
        db(),
        o.id,
        u.id!,
        a.response,
        a.publish
          ? {
              locale: o.snapshot.locale,
              version: consentVersion(
                (await readPreferences(db())).reward.percent,
              ),
            }
          : undefined,
      );
    },
  ),
  tool(
    "withdraw_feedback",
    "Withdraw publication permission.",
    order,
    "review",
    async (a) => {
      const user = await who();
      required(await personalOrder(a.orderId));
      return withdraw(db(), a.orderId, user.id!);
    },
  ),
  tool(
    "ask_shop",
    "Submit a contact form. On dev this is a preview only.",
    { email: z.email(), order: z.string().default(""), message: text },
    "review",
    async (a, c) => sendInquiry(form({ ...a, id: required(c.operationId) })),
  ),
  tool(
    "account",
    "View contact information, saved address and reminder setting.",
    {},
    "read",
    async () => {
      const user = await who();
      const row = required(
        await getDb().query.users.findFirst({
          columns: { reminderLocale: true },
          where: eq(users.id, user.id!),
        }),
      );
      return {
        ...user,
        reminders: ["en", "sk"].includes(row.reminderLocale ?? ""),
      };
    },
  ),
  tool(
    "update_account",
    "Update saved contact details, address and reminder preference.",
    {
      name: accountField,
      company: accountField,
      companyId: accountField,
      taxId: accountField,
      vatId: accountField,
      phone: accountField,
      street: accountField,
      additional: accountField,
      city: accountField,
      zip: accountField,
      country: accountField,
      reminders: z.boolean().optional(),
    },
    "review",
    async (a) => {
      const user = await who(),
        row = required(
          await getDb().query.users.findFirst({
            columns: { reminderLocale: true },
            where: eq(users.id, user.id!),
          }),
        );
      return saveAccount(
        form({
          ...user,
          ...user.address,
          ...a,
          remindersBefore: row.reminderLocale ? "yes" : null,
          reminders:
            (a.reminders ?? ["en", "sk"].includes(row.reminderLocale ?? ""))
              ? "yes"
              : null,
        }),
      );
    },
  ),
  tool(
    "correction_draft",
    "Get correction flags, upload handles and editable proposal.",
    order,
    "read",
    async (a, c) => {
      await who();
      const o = required(await personalOrder(a.orderId));
      if (!enabled()) throw new Problem("Corrections disabled");
      const record = required((await requests(o.id))[0]);
      return {
        requestId: record.id,
        flags: record.flags,
        originals: [
          ...o.snapshot.lines.flatMap((l) => l.item.files.items),
          ...record.uploads,
        ].map((file) => ({
          photoHandle: digest(file.s3Key),
          name: file.name,
          download:
            c.origin +
            "/api/corrections/" +
            encodeURIComponent(o.id) +
            "?key=" +
            digest(file.s3Key),
        })),
        uploads: record.uploads.map((f) => ({
          id: f.id,
          name: f.name,
          photoHandle: digest(f.s3Key),
        })),
        proposal: clientDraft(draft(previewSnapshot(o.snapshot))),
      };
    },
  ),
  tool(
    "correction_upload",
    "Provide a replacement original for a correction request.",
    { ...order, requestId: id, file: attachment.optional() },
    "edit",
    async (a, c) =>
      upload(
        c,
        { kind: "correction", orderId: a.orderId, requestId: a.requestId },
        a.file,
      ),
    { attachment: true },
  ),
  tool(
    "respond_to_correction",
    "Review and submit corrections using the edited proposal and answers.",
    correction,
    "review",
    async (a) => {
      const r = await reviewChanges(a);
      if (!("revision" in r) || !r.answered) return false;
      return reviewCorrection(
        a.orderId,
        a.requestId,
        correctionInput(a.proposal),
        a.answers,
        r.revision,
      );
    },
    { review: reviewChanges },
  ),
  tool(
    "open_invitation",
    "Open a protected form to add a gallery for this connection. Never ask for a private URL or secret in chat.",
    {},
    "read",
    async (_, c) => ({
      openAt:
        c.origin + "/api/connections?invite=" + encodeURIComponent(c.grant.id),
      instruction:
        "Paste the invitation only on Pixea, then refresh shared_galleries.",
    }),
  ),
  tool(
    "save_favourites",
    "Store distinct ascending photo indexes for this connection for up to 24 hours. Use Load in the gallery to copy to this browser. Use [] to clear.",
    { galleryId: z.uuid(), revision, indexes: favourites },
    "edit",
    async (a, c) =>
      exchangeDraft(
        c.grant,
        { kind: "favourites", galleryId: a.galleryId, revision: a.revision },
        a.indexes,
      ),
  ),
  tool(
    "shared_galleries",
    "Current invitations on this host. Use open_invitation to add a private link in Pixea.",
    { page },
    "read",
    async (a, c) => {
      if (c.grant.principal.startsWith("g:")) {
        const rows = await db()
          .prepare(
            "SELECT substr(topic,12) id FROM mcpDraft WHERE grantId=? AND topic LIKE 'invitation:%' AND expires>? ORDER BY topic LIMIT 40 OFFSET ?",
          )
          .bind(c.grant.id, Date.now(), (a.page - 1) * 40)
          .all<{ id: string }>();
        const galleries = [];
        for (const row of rows.results) {
          const current = await sharedGallery(row.id);
          if (current) {
            const { id, revision, title, expiresAt } = current.gallery;
            galleries.push({ id, revision, title, expiresAt });
          }
        }
        return {
          galleries,
          nextPage: rows.results.length === 40 ? a.page + 1 : null,
        };
      }
      const user = await who();
      return {
        galleries: (
          await db()
            .prepare(
              `SELECT g.id,g.revision,g.title,g.expiresAt FROM gallery g JOIN galleryRecipient r ON g.id=r.galleryId AND g.share=r.invitation JOIN photographer p ON p.userId=g.photographerId WHERE r.userId=? AND ${studioAccess} AND g.host=? AND (g.expiresAt IS NULL OR g.expiresAt>?) ORDER BY g.id LIMIT 100 OFFSET ?`,
            )
            .bind(
              user.id,
              new URL(c.origin).host,
              Date.now(),
              (a.page - 1) * 100,
            )
            .all()
        ).results,
      };
    },
    card,
  ),
  tool(
    "shared_photos",
    "View photos and private web downloads in an invited gallery.",
    { galleryId: z.uuid(), page },
    "read",
    async (a, c) => {
      const { gallery } = required(await sharedGallery(a.galleryId)),
        photos = await originals(a.galleryId);
      return {
        revision: gallery.revision,
        count: photos.length,
        coverId: gallery.coverId,
        favourites:
          (
            await exchangeDraft(c.grant, {
              kind: "favourites",
              galleryId: gallery.id,
              revision: gallery.revision,
            })
          ).draft ?? [],
        photos: photos.slice((a.page - 1) * 40, a.page * 40).map((p, i) => ({
          ...p,
          index: (a.page - 1) * 40 + i,
          download:
            clientMay(gallery).download &&
            c.origin +
              "/api/gallery/" +
              gallery.id +
              "?v=" +
              gallery.revision +
              "&photo=" +
              p.id,
        })),
      };
    },
  ),
  tool(
    "download_selection",
    "Prepare protected ZIP links for all photos or a favourite selection by ascending zero-based index.",
    {
      galleryId: z.uuid(),
      revision,
      indexes: z.array(revision).min(1).optional(),
    },
    "read",
    async (a, c) => {
      const { gallery } = required(await sharedGallery(a.galleryId));
      if (gallery.revision !== a.revision)
        throw new Problem("Gallery changed.");
      if (!clientMay(gallery).download)
        throw new Problem("The photographer has turned downloads off.");
      const selected = required(
        selectPhotos(
          await originals(a.galleryId),
          a.indexes?.join(",") ?? null,
        ),
      );
      return {
        parts: splitDelivery(selected).map((part, i) => ({
          bytes: part.size,
          url:
            c.origin +
            "/api/gallery/" +
            gallery.id +
            "?v=" +
            a.revision +
            "&part=" +
            (i + 1) +
            (a.indexes ? "&only=" + a.indexes.join(",") : ""),
        })),
      };
    },
  ),
  tool(
    "send_selection",
    "Send picked photos with optional notes to the photographer. Pass zero-based indexes. Sending again with the returned selectionId replaces the earlier selection.",
    {
      galleryId: z.uuid(),
      revision,
      photos: z
        .array(
          z.object({
            index: revision,
            note: z.string().trim().max(300).optional(),
          }),
        )
        .min(1)
        .max(500),
      name: z.string().trim().max(100).default(""),
      selectionId: z.uuid().optional(),
    },
    "review",
    async (a) => {
      const { gallery } = required(await sharedGallery(a.galleryId));
      if (gallery.revision !== a.revision)
        throw new Problem("Gallery changed.");
      const photos = await originals(a.galleryId);
      const selectionId = a.selectionId ?? crypto.randomUUID();
      const sent = await sendSelection(a.galleryId, {
        id: selectionId,
        name: a.name,
        photos: a.photos.map(({ index, note }) => ({
          id: required(photos[index]).id,
          note,
        })),
      });
      return sent && { selectionId, photos: a.photos.length };
    },
  ),
  tool(
    "print_selection",
    "Add all or selected gallery photos to the cart. Pass ascending zero-based indexes.",
    {
      galleryId: z.uuid(),
      revision,
      indexes: z.array(revision).min(1).optional(),
      ...product,
      updated: id,
    },
    "edit",
    async (a, c) => {
      required(await sharedGallery(a.galleryId));
      const added = await printSelection(
        a.galleryId,
        a.revision,
        a.indexes?.join(",") ?? null,
        a.productId,
        a.updated,
        c.locale,
      );
      return added && { ...added, url: c.origin + added.url };
    },
  ),
];
