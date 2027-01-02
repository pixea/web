// Keys are the OAuth audiences and URL segments. Remote and stdio clients
// share the same MCP names and browser consent titles.
export const servers = {
  customer: { name: "pixea-customer", title: "Pixea Customer" },
  studio: { name: "pixea-studio", title: "Pixea Studio" },
  admin: { name: "pixea-admin", title: "Pixea Admin" },
} as const;

export const idleDays = {
  customer: 180,
  studio: 90,
  admin: 30,
} as const satisfies Record<keyof typeof servers, number>;

// A successful refresh restarts only the idle window. Consent never moves.
export const reviewDays = {
  customer: 365,
  studio: 180,
  admin: 90,
} as const satisfies Record<keyof typeof servers, number>;
