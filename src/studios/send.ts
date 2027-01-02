import { revalidatePath } from "next/cache";
import getDb from "@/db";
import { saveSelection, type SelectionInput } from "./selections";
import { sharedGallery } from "./server";

/** Gives the photographer the photos a client picked. */
export async function sendSelection(id: string, input: SelectionInput) {
  if (!(await sharedGallery(id))) return false;
  const saved = await saveSelection(getDb().$client, id, input);
  revalidatePath("/[locale]/gallery/manage", "layout");
  return saved;
}
