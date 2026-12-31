import { cartPreview, staffPreview, galleryPreview } from "./previews";
import { customerTools } from "./customer";
import { staffTools } from "./staff";
import { professionalTools } from "./professionals";
import { reviewStatus } from "./reviews";
import { id, tool, type Tool } from "./tools";
import type { Audience } from "./oauth";

const status = tool(
  "review_status",
  "Check a requested change after the user reviews it in Pixea.",
  { reviewId: id },
  "read",
  async (a, c) => reviewStatus(a.reviewId, c.grant),
);
export const registry: Record<Audience, Tool[]> = {
  customer: [...customerTools, cartPreview, galleryPreview(false), status],
  staff: [...staffTools, staffPreview, status],
  professionals: [...professionalTools, galleryPreview(true), status],
};
