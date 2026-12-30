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
  ["guest", ["phone/[locale]"], [], "Scoped phone pairing"],
  [
    "invitee",
    ["gallery", "gallery/[id]"],
    [],
    "Gallery access, downloads and print selection",
  ],
  [
    "photographer",
    ["gallery/manage", "gallery/manage/[id]"],
    [],
    "Studio and gallery management",
  ],
  [
    "staff",
    ["orders"],
    ["pending_orders"],
    "Search, pagination and fulfilled order history",
  ],
  [
    "staff",
    ["orders/[id]", "orders/accounting", "orders/attention", "orders/messages", "orders/transfers"],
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
  const paths = matrix.flatMap(([, screens]) => screens);
  for (const path of routes)
    if (!paths.includes(path)) throw Error("Unmapped page " + path);
  for (const [role, , names] of matrix) {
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
