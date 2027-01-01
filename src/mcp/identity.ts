// Keys are the OAuth audiences and URL segments. Remote and stdio clients
// share the same MCP names and browser consent titles.
export const servers = {
  customer: { name: "pixea-customer", title: "Pixea Customer" },
  studio: { name: "pixea-studio", title: "Pixea Studio" },
  admin: { name: "pixea-admin", title: "Pixea Admin" },
} as const;
