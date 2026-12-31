export const coverage = [
  [
    "customer",
    ["", "product/[slug]", "order/selection"],
    ["list_products"],
    "Product details, availability and help",
  ],
  [
    "customer",
    ["order", "order/item/[id]"],
    ["quote_prints", "find_pickup_points"],
    "Upload, save, size changes, saved delivery and confirmed checkout",
  ],
  [
    "customer",
    ["about", "contact", "delivery", "terms", "privacy"],
    ["shop_information"],
    "Approved policies and contact form submission",
  ],
  [
    "customer",
    ["auth", "auth/verify", "order/resume", "receipt/[id]"],
    [],
    "Cart and account recovery, order status, corrections and feedback",
  ],
  ["customer", ["phone/[locale]"], [], "Scoped guest phone pairing"],
  [
    "customer",
    ["gallery", "gallery/[id]"],
    [],
    "Invitation access, favourites, downloads and print selection",
  ],
  [
    "professionals",
    ["gallery/manage"],
    ["list_galleries"],
    "Studio settings and creating galleries",
  ],
  [
    "professionals",
    ["gallery/manage/[id]"],
    [],
    "Uploads, delivery, sharing, expiry changes and revocation",
  ],
  ["staff", ["dashboard"], [], "Overview of open orders, issues and messages"],
  ["staff", ["orders"], ["pending_orders", "order_history"], "Order search"],
  [
    "staff",
    [
      "orders/[id]",
      "orders/accounting",
      "orders/attention",
      "orders/messages",
      "orders/transfers",
    ],
    [],
    "Production including correction and delivery checks, communications, downloads and payments",
  ],
  ["staff", ["orders/feedback"], [], "Anonymous feedback moderation"],
  [
    "staff",
    ["margin", "rewards", "products", "products/[id]"],
    [],
    "Reports, promotions and product settings",
  ],
  ["staff", ["users", "users/[id]"], [], "Access administration"],
  ["staff", ["shop-details"], [], "Contact and company details"],
  [
    "reviewer",
    [
      "design",
      "design/home",
      "design/product",
      "design/photos",
      "design/order",
    ],
    [],
    "Design preview with example data, absent from production",
  ],
];

export function verifyCoverage(routes, tools, matrix = coverage) {
  const audiences = ["customer", "professionals", "staff"];
  for (const audience of audiences)
    if (!Array.isArray(tools[audience]))
      throw Error("Missing server " + audience);
  for (const role of Object.keys(tools))
    if (!audiences.includes(role)) throw Error("Unknown server " + role);
  const paths = matrix.flatMap(([, screens]) => screens);
  for (const path of routes)
    if (!paths.includes(path)) throw Error("Unmapped page " + path);
  for (const [role, , names] of matrix) {
    if (!audiences.includes(role) && !(role === "reviewer" && !names.length))
      throw Error("Unknown audience " + role);
    for (const name of names)
      if (!tools[role]?.includes(name))
        throw Error("Missing " + role + " tool " + name);
  }
  for (const [role, names] of Object.entries(tools)) {
    for (const name of names)
      if (
        !matrix.some(([r, , required]) => r === role && required.includes(name))
      )
        throw Error("Unmapped " + role + " tool " + name);
  }
}

// Use the same page inventory for the hosted adapters. Tools that produce an
// approval link share review_status. Login and secret handoffs stay in Pixea.
const remote = {
  "": "list_products",
  order:
    "cart print_item quote_prints find_pickup_points upload_photo crop_preview set_size set_option set_copies set_crop switch_product remove_photo remove_item mix_sizes batch_copies undo_print print_instructions print_note confirm_settings checkout review_status",
  about: "shop_information ask_shop",
  auth: "account update_account recover_order my_orders receipt reply_to_shop reorder feedback withdraw_feedback correction_draft correction_upload respond_to_correction",
  "phone/[locale]": "pair_phone end_sharing",
  gallery:
    "shared_galleries shared_photos print_selection download_selection gallery_preview",
  "gallery/manage":
    "studio save_studio list_galleries create_gallery review_status",
  "gallery/manage/[id]":
    "gallery upload_photo gallery_preview edit_gallery manage_gallery",
  orders: "pending_orders order_history search_orders attention review_status",
  "orders/[id]":
    "order_details print_files print_preview photo_inventory update_order cancel_order set_photo_hold record_materials request_correction order_messages resolve_replies resolve_inbound message_history support_inbox resolve_support send_message outbox record_payment bank_transfer review_transfer link_transfer invoices issue_invoice invoice_delivery refund accounting_month export_month",
  "orders/feedback": "feedback_queue moderate_feedback",
  margin:
    "margin_report manage_products save_product draft_product delete_product reward_policy save_reward_policy",
  users: "users save_user delete_user approve_professional customer_price",
};
export const remoteCoverage = coverage.map(([who, paths]) => [
  who,
  paths,
  remote[paths[0]]?.split(" ") ?? [],
]);
