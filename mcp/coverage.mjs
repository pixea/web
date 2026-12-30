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
    "Production, communications, downloads and payments",
  ],
  ["staff", ["orders/feedback"], [], "Anonymous feedback moderation"],
  [
    "staff",
    ["margin", "rewards", "products", "products/[id]"],
    [],
    "Reports, promotions and product settings",
  ],
  ["staff", ["users", "users/[id]"], [], "Access administration"],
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
