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
  [
    "customer",
    ["gallery", "gallery/[id]"],
    [],
    "Invitation access, favourites, downloads and print selection",
  ],
  [
    "studio",
    ["gallery/manage"],
    ["list_galleries"],
    "Gallery overview and creating galleries",
  ],
  [
    "studio",
    ["studio/clients", "studio/orders", "studio/prices", "studio/brand"],
    [],
    "Clients, own orders, own price list and studio branding",
  ],
  [
    "studio",
    ["gallery/manage/[id]"],
    [],
    "Uploads, delivery, sharing, expiry changes and revocation",
  ],
  ["admin", ["dashboard"], [], "Overview of open orders, issues and messages"],
  ["admin", ["orders"], ["pending_orders", "order_history"], "Order search"],
  ["admin", ["materials"], [], "Material stock"],
  [
    "admin",
    [
      "orders/[id]",
      "orders/accounting",
      "orders/payments",
      "orders/attention",
      "orders/review",
      "orders/production",
      "orders/dispatch",
      "orders/messages",
      "orders/transfers",
    ],
    [],
    "Production including correction and delivery checks, communications, downloads and payments",
  ],
  ["admin", ["changelog"], [], "App version and what changed"],
  ["admin", ["orders/feedback"], [], "Anonymous feedback moderation"],
  [
    "admin",
    ["margin", "rewards", "products", "products/[id]"],
    [],
    "Reports, promotions and product settings",
  ],
  ["admin", ["users", "users/[id]"], [], "Access administration"],
  ["admin", ["settings", "shop-details"], [], "Shop settings"],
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
  const audiences = ["customer", "studio", "admin"];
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

// The local read-only demo above has a different contract from the remote
// servers. Map every real page independently, even if several use one tool.
const remote = {
  customer: {
    "": "list_products shop_information",
    "product/[slug]": "list_products quote_prints",
    "order/selection": "list_products",
    order:
      "cart remove_item find_pickup_points checkout_draft save_checkout_draft checkout review_status",
    "order/item/[id]":
      "cart print_item quote_prints upload_photo crop_preview set_size set_option set_copies set_crop switch_product remove_photo mix_sizes batch_copies undo_print print_instructions print_note confirm_settings",
    about: "shop_information",
    contact: "shop_information ask_shop",
    delivery: "shop_information find_pickup_points",
    terms: "shop_information",
    privacy: "shop_information",
    auth: "account update_account my_orders",
    "auth/verify": "account",
    "order/resume": "cart recover_order",
    "receipt/[id]":
      "receipt recover_order reply_to_shop reorder feedback withdraw_feedback correction_draft correction_upload respond_to_correction",
    gallery: "open_invitation shared_galleries",
    "gallery/[id]":
      "shared_photos save_favourites print_selection download_selection send_selection gallery_preview",
  },
  studio: {
    changelog: "changelog",
    "gallery/manage": "list_galleries create_gallery review_status",
    "studio/clients": "studio_clients",
    "studio/orders": "studio_orders",
    "studio/prices": "studio_prices",
    "studio/brand": "studio save_studio suggest_brand",
    "gallery/manage/[id]":
      "gallery upload_photo gallery_preview edit_gallery manage_gallery client_selections finish_selection",
  },
  admin: {
    dashboard:
      "pending_orders attention order_history support_inbox search_shop",
    orders:
      "pending_orders order_history search_orders attention review_status",
    "orders/[id]":
      "order_details print_files print_preview photo_inventory update_order cancel_order set_photo_hold record_materials request_correction order_messages resolve_replies outbox team_note save_team_note record_payment invoices order_documents issue_invoice invoice_delivery refund",
    "orders/review":
      "pending_orders order_details photo_inventory print_preview update_order request_correction",
    "orders/production": "production_queue update_production",
    "orders/dispatch": "dispatch_queue update_dispatch",
    "orders/payments": "payments remind_payment",
    "orders/accounting":
      "accounting_month accounting_versions export_month mark_month_sent",
    "orders/attention": "attention postpone_problems resolve_inbound",
    "orders/messages":
      "message_history support_inbox resolve_support send_message outbox",
    "orders/transfers": "bank_transfer review_transfer link_transfer",
    changelog: "changelog",
    "orders/feedback":
      "feedback_queue feedback_report label_feedback moderate_feedback save_shop_setting",
    margin: "margin_report",
    rewards: "reward_policy save_reward_policy",
    products: "manage_products",
    "products/[id]":
      "manage_products save_product product_draft_schema draft_product arrange_products show_product delete_product",
    users: "users add_customer",
    "users/[id]": "users save_user delete_user customer_price",
    materials: "stock_report change_stock",
    "shop-details": "shop_details",
    settings:
      "shop_settings save_shop_setting shop_details check_shop_details save_shop_details save_delivery_settings shop_capabilities",
  },
};
export const remoteCoverage = [
  ...Object.entries(remote).flatMap(([role, pages]) =>
    Object.entries(pages).map(([route, names]) => [
      role,
      [route],
      names.split(" "),
    ]),
  ),
  ...coverage.filter(([role]) => role === "reviewer"),
];

// Include multiplexed operations in the SDK check. A tool can still exist
// after a supported action or a required UI input has been removed.
export const operations = {
  studio: {
    edit_gallery: {
      operation: ["rename", "cover", "details", "section"],
      client: null,
      allowDownload: null,
      allowPrint: null,
      photos: null,
      section: null,
      agreed: null,
      note: null,
      clientEmail: null,
      remind: null,
      password: null,
    },
    studio_orders: { galleryId: null },
    finish_selection: { done: null },
    manage_gallery: {
      operation: ["share", "stop", "remove", "extend"],
      photo: null,
      extra: null,
      deadline: null,
    },
    upload_photo: { pendingId: null, file: null },
    save_studio: {
      name: null,
      slug: null,
      accent: null,
      background: null,
      typography: null,
      tagline: null,
      website: null,
      phone: null,
      signature: null,
      removeLogo: null,
      pickLogo: null,
      file: null,
    },
  },
  admin: {
    refund: { "request.action": ["prepare", "discard", "submit"] },
    outbox: { operation: ["check", "retry", "accepted", "rejected"] },
    invoice_delivery: { operation: ["check", "dispatch", "resend"] },
    moderate_feedback: { action: ["publish", "hide"] },
    review_transfer: { kind: ["note", "close"] },
    record_payment: { method: ["collection", "transfer"] },
    save_shop_setting: {
      key: [
        "hours",
        "limits",
        "margin",
        "payments",
        "mails",
        "replies",
        "reward",
      ],
      value: null,
      revision: null,
    },
    postpone_problems: { keys: null, on: null },
    change_stock: { change: null },
    update_dispatch: {
      operation: ["pack", "unpack", "hand_over", "delivered"],
      tracking: null,
    },
    update_production: {
      operation: [
        "start",
        "finish",
        "reopen",
        "report_misprint",
        "reprinted",
        "move",
      ],
      itemId: null,
      misprintId: null,
      photoId: null,
      copies: null,
      reason: null,
    },
    update_order: {
      status: ["new", "processed", "prepared", "delivery", "delivered"],
    },
    draft_product: { mode: ["create", "update"] },
    save_delivery_settings: {
      packeta: null,
      dpd: null,
      cod: null,
      locations: null,
    },
    save_shop_details: { values: null, revision: null },
    save_user: { roles: ["customer", "photographer", "admin"] },
  },
  customer: {
    mix_sizes: { mode: ["move", "extra"] },
    checkout: {
      "details.payment": ["collection", "transfer"],
      "details.delivery": ["courier", "zbox"],
    },
    shop_information: { policy: ["delivery", "terms", "privacy"] },
    upload_photo: { file: null, itemId: null },
    print_selection: { indexes: null },
    download_selection: { indexes: null },
    save_favourites: { indexes: null, revision: null },
  },
};
function fields(schema, parts) {
  if (!schema) return [];
  return [
    ...(schema.anyOf ?? schema.oneOf ?? []).flatMap((s) => fields(s, parts)),
    ...(parts.length
      ? fields(schema.properties?.[parts[0]], parts.slice(1))
      : [schema]),
  ];
}
export function verifyOperations(servers) {
  for (const [role, tools] of Object.entries(operations)) {
    for (const [name, inputs] of Object.entries(tools)) {
      const schema = servers[role].find(
        (tool) => tool.name === name,
      )?.inputSchema;
      for (const [path, required] of Object.entries(inputs)) {
        const nodes = fields(schema, path.split("."));
        const values = nodes.flatMap(
          (node) => node.enum ?? node.items?.enum ?? [node.const],
        );
        if (!nodes.length || required?.some((v) => !values.includes(v)))
          throw Error(
            "Missing operation or field " + role + "." + name + "." + path,
          );
      }
    }
  }
}
