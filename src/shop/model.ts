import type { Billing } from "./invoices/model";
import type { OrderItemPayload } from "@/db/validation";
import type { Locales } from "@/i18n/locales";

export type Delivery = "courier" | "zbox" | "personal";
export type Payment = "transfer" | "collection";
export type Rate = { fee: number; collection?: number };
export type Destination = { noCod?: boolean; id: string; label: string };
export type Address = {
  street: string;
  additional: string;
  zip: string;
  city: string;
};
export type Shipping = {
  personal?: Rate;
  locations?: Destination[];
  recipientRequired?: boolean;
  courier?: Rate;
  zbox?: Rate;
  points: Destination[];
  suggestions: Address[];
  transfer: boolean;
  billing?: boolean;
};
export type Details = {
  billing?: Billing;
  email: string;
  recipient?: string;
  /** Goes straight to a photographer's client, with no prices inside. */
  unpriced?: boolean;
  phone: string;
  delivery: Delivery;
  payment: Payment;
  point: string;
  address: Address;
};
export type Saving = {
  reason?: string;
  expiresAt?: number;
  eligible: number;
  cents: number;
} & (
  | { source?: "reminder" | "feedback"; percent: number }
  | { source: "customer"; percent?: number }
);
export type Line = {
  beforeReward?: number;
  customerPercent?: number;
  galleryDiscountCents?: number;
  item: OrderItemPayload;
  name: Record<Locales, string>;
  options: Record<Locales, string[]>;
  quantity: number;
  perPhoto: boolean;
  cents: number;
};
export type Bank = { name: string; iban: string };
export type Snapshot = {
  invoicePolicy?: "PX-SK-1";
  locale: Locales;
  lines: Line[];
  reward?: Saving;
  checkout: Details;
  destination: string;
  deliveryFee: number;
  paymentFee: number;
  total: number;
  bank?: Bank;
  /** Which terms and privacy texts the customer agreed to, and when. */
  terms?: {
    version: string;
    accepted: string;
    invoiceDelivery?: "pdf-and-paper-v1";
  };
};
