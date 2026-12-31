import { cache } from "react";
import { loadShop } from "@/lib/shop-details";
import getDb from ".";

/** The current contact and company details, read once per page. */
export const getShop = cache(() => loadShop(getDb().$client));
