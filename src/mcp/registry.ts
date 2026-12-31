import { cartPreview, staffPreview, galleryPreview } from "./previews";
import { customerTools } from "./customer";
import { staffTools } from "./staff";
import { professionalTools } from "./professionals";
import { reviewStatus } from "./reviews";
import { id, tool, type Tool } from "./tools";
import type { Audience } from "./oauth";

const status = tool(
  "review_status",
  "Check the outcome after review. If needs_verification, open verifyAt in Pixea. Never repeat an uncertain change.",
  { reviewId: id },
  "read",
  async (a, c) => reviewStatus(a.reviewId, c.grant),
);
export const registry: Record<Audience, Tool[]> = {
  customer: [...customerTools, cartPreview, galleryPreview(false), status],
  staff: [...staffTools, staffPreview, status],
  professionals: [...professionalTools, galleryPreview(true), status],
};
