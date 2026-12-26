import { createElement, type ReactNode } from "react";
import { marked, type MarkedToken, type Token } from "marked";

export const policies = ["delivery", "terms", "privacy"] as const;

export function contactDetails({
  email = "",
  phone = "",
}: {
  email?: string;
  phone?: string;
}) {
  return {
    email: /^[\w.+-]+@[\w.-]+\.[a-z]{2,}$/i.test(email) ? email : null,
    phone: /^\+[1-9]\d{6,14}$/.test(phone.replaceAll(" ", "")) ? phone : null,
  };
}

function render(tokens: Token[]): ReactNode[] {
  return tokens.map((token, key) => {
    const node = token as MarkedToken;
    switch (node.type) {
      case "space":
        return null;
      case "br":
        return createElement("br", { key });
      case "escape":
        return node.text;
      case "text":
        return node.tokens ? render(node.tokens) : node.text;
      case "heading":
        return createElement(
          node.depth <= 2 ? "h2" : "h3",
          { key },
          render(node.tokens),
        );
      case "paragraph":
      case "em":
      case "strong":
        return createElement(
          node.type === "paragraph" ? "p" : node.type,
          { key },
          render(node.tokens),
        );
      case "list":
        return createElement(
          node.ordered ? "ol" : "ul",
          { key },
          render(node.items),
        );
      case "list_item":
        return createElement("li", { key }, render(node.tokens));
      case "link": {
        const url = new URL(node.href);
        if (
          !["https:", "mailto:", "tel:"].includes(url.protocol) ||
          url.username ||
          url.password
        ) {
          throw new Error("Unsupported link");
        }
        return createElement("a", { key, href: url.href }, render(node.tokens));
      }
      default:
        throw new Error("Unsupported Markdown");
    }
  });
}

export function approvedPage(page?: { approved: boolean; markdown: string }) {
  if (
    page?.approved !== true ||
    typeof page.markdown !== "string" ||
    !page.markdown.trim()
  )
    return null;
  try {
    const tokens = marked.lexer(page.markdown);
    return tokens.length ? render(tokens) : null;
  } catch {
    return null;
  }
}
