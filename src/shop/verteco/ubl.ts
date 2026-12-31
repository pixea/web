import { isValidIBAN } from "ibantools";
import type { Seller } from "../../lib/shop-details.ts";
import {
  billing,
  structuredRequired,
  vat,
  type Billing,
  type Details,
  type Issued,
  type Position,
} from "../invoices/model.ts";

const custom =
  "urn:cen.eu:en16931:2017#compliant#urn:fdc:peppol.eu:2017:poacc:billing:3.0";
const process = "urn:fdc:peppol.eu:2017:poacc:billing:01:1.0";
const base = "urn:oasis:names:specification:ubl:schema:xsd:";
const tax = "<cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme>";
const category = "<cbc:ID>S</cbc:ID><cbc:Percent>23</cbc:Percent>" + tax;
export const sender = "0245:2020015547";

type Company = Extract<Billing, { type: "business" }>;
export function recipient(
  input: Billing,
  date: string,
  seller: Pick<Seller, "taxId" | "companyId">,
) {
  const buyer = billing.parse(input);
  if (
    buyer.type !== "business" ||
    !structuredRequired(buyer, date) ||
    buyer.taxId === seller.taxId ||
    buyer.companyId === seller.companyId ||
    (buyer.vatId &&
      !/^SK7[01]/.test(buyer.vatId) &&
      buyer.vatId !== "SK" + buyer.taxId)
  )
    throw Error("Buyer requires review");
  return buyer;
}

export function documentType(credit: boolean) {
  const name = credit ? "CreditNote" : "Invoice";
  return base + name + "-2::" + name + "##" + custom + "::2.1";
}

function escape(value: string) {
  if (!value || /[\p{Cc}\p{Cf}]/u.test(value)) throw Error("Invalid XML value");
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function amount(field: string, cents: number) {
  if (!Number.isSafeInteger(cents)) throw Error("Invalid amount");
  return `<cbc:${field} currencyID="EUR">${(cents / 100).toFixed(2)}</cbc:${field}>`;
}

function party(p: Company | Details["seller"]) {
  const extra =
    "additional" in p && p.additional
      ? `<cbc:AdditionalStreetName>${escape(p.additional)}</cbc:AdditionalStreetName>`
      : "";
  const registered =
    "register" in p && p.register
      ? `<cbc:CompanyLegalForm>${escape(p.register)}</cbc:CompanyLegalForm>`
      : "";
  return `<cac:Party>
  <cbc:EndpointID schemeID="0245">${p.taxId}</cbc:EndpointID>
  <cac:PostalAddress><cbc:StreetName>${escape(p.street)}</cbc:StreetName>${extra}<cbc:CityName>${escape(p.city)}</cbc:CityName><cbc:PostalZone>${escape(p.zip)}</cbc:PostalZone><cac:Country><cbc:IdentificationCode>SK</cbc:IdentificationCode></cac:Country></cac:PostalAddress>
  ${p.vatId ? `<cac:PartyTaxScheme><cbc:CompanyID>${p.vatId}</cbc:CompanyID>${tax}</cac:PartyTaxScheme>` : ""}
  <cac:PartyLegalEntity><cbc:RegistrationName>${escape(p.name)}</cbc:RegistrationName><cbc:CompanyID>${p.companyId}</cbc:CompanyID>${registered}</cac:PartyLegalEntity>
  </cac:Party>`;
}

function detail(
  row: Position,
  index: number,
  net: number,
  credit: boolean,
  advance?: string,
) {
  const tag = credit ? "CreditNoteLine" : "InvoiceLine";
  const qty = credit ? "CreditedQuantity" : "InvoicedQuantity";
  const count = advance ? -1 : row.quantity;
  const discount = row.discountCents - vat(row.discountCents);
  if (
    !Number.isSafeInteger(row.quantity) ||
    row.quantity <= 0 ||
    !Number.isSafeInteger(discount) ||
    discount < 0 ||
    (advance ? net > 0 : net < 0)
  )
    throw Error("Check line");
  const allowance = discount
    ? `<cac:AllowanceCharge><cbc:ChargeIndicator>false</cbc:ChargeIndicator><cbc:AllowanceChargeReasonCode>95</cbc:AllowanceChargeReasonCode>${amount("Amount", discount)}</cac:AllowanceCharge>`
    : "";
  const ref = advance
    ? `<cac:DocumentReference><cbc:ID>${escape(advance)}</cbc:ID><cbc:DocumentTypeCode>130</cbc:DocumentTypeCode></cac:DocumentReference>`
    : "";
  return `<cac:${tag}>
  <cbc:ID>${index + 1}</cbc:ID>
  <cbc:${qty} unitCode="C62">${count}</cbc:${qty}>
  ${amount("LineExtensionAmount", net)}${ref}${allowance}
  <cac:Item><cbc:Name>${escape(row.label)}</cbc:Name><cac:ClassifiedTaxCategory>${category}</cac:ClassifiedTaxCategory></cac:Item>
  <cac:Price>${amount("PriceAmount", Math.abs(net) + discount)}<cbc:BaseQuantity unitCode="C62">${row.quantity}</cbc:BaseQuantity></cac:Price>
  </cac:${tag}>`;
}

function amounts(doc: Issued) {
  const d = doc.snapshot;
  const credit = doc.kind === "correction";
  const original = d.original;
  const prepaid = d.advance;
  if (
    doc.netCents + doc.vatCents !== doc.grossCents ||
    doc.balanceCents !== doc.grossCents - doc.appliedCents ||
    d.vatRate !== 23 ||
    (prepaid &&
      (doc.kind !== "supply" ||
        prepaid.cents !== doc.appliedCents ||
        prepaid.vatCents !== vat(prepaid.cents))) ||
    (credit
      ? !original ||
        !original.issueDate ||
        !d.allocation ||
        !doc.originalId ||
        doc.grossCents >= 0 ||
        original.grossCents + doc.grossCents !== original.revisedCents ||
        doc.appliedCents !== 0
      : original ||
        doc.grossCents <= 0 ||
        doc.appliedCents < 0 ||
        doc.appliedCents > doc.grossCents)
  )
    throw Error("Check totals");
  let gross = original?.grossCents ?? 0;
  let extension = 0;
  const lines = d.lines.map((line, index) => {
    const before = gross;
    gross += line.grossCents;
    const net =
      (line.grossCents - vat(gross) + vat(before)) * (credit ? -1 : 1);
    extension += net;
    return detail(line, index, net, credit);
  });
  const sign = credit ? -1 : 1;
  const net =
    sign * doc.netCents - (prepaid ? prepaid.cents - prepaid.vatCents : 0);
  const tax = sign * doc.vatCents - (prepaid?.vatCents ?? 0);
  if (prepaid) {
    const deduction = prepaid.vatCents - prepaid.cents;
    extension += deduction;
    const label = d.locale === "sk" ? "Odpočet preddavku" : "Advance applied";
    lines.push(
      detail(
        { label, quantity: 1, discountCents: 0, grossCents: -prepaid.cents },
        lines.length,
        deduction,
        false,
        prepaid.number,
      ),
    );
  }
  if (
    !lines.length ||
    extension !== net ||
    gross !== (original?.revisedCents ?? doc.grossCents) ||
    net < 0 ||
    tax < 0
  )
    throw Error("Check line totals");
  const paid = doc.appliedCents - (prepaid?.cents ?? 0);
  const balance = sign * doc.balanceCents;
  if (paid < 0 || net + tax - paid !== balance) throw Error("Check balance");
  return { net, tax, paid, balance, lines };
}

export function ubl(doc: Issued, account?: string) {
  const d = doc.snapshot;
  const { seller } = d;
  const buyer = recipient(d.buyer, doc.issueDate, seller);
  if (
    d.structuredDelivery !== "verteco" ||
    !seller.register ||
    sender !== "0245:" + seller.taxId ||
    !/^PX-[FZD]-\d{4}-\d{6,}$/.test(doc.number) ||
    !/^\d{10}$/.test(d.reference)
  )
    throw Error("Check seller or number");
  const credit = doc.kind === "correction";
  const advance = doc.kind === "advance";
  const name = credit ? "CreditNote" : "Invoice";
  const { net, tax, paid, balance, lines } = amounts(doc);
  const ref = d.original
    ? `<cac:BillingReference><cac:InvoiceDocumentReference><cbc:ID>${escape(d.original.number)}</cbc:ID><cbc:IssueDate>${escape(d.original.issueDate!)}</cbc:IssueDate></cac:InvoiceDocumentReference></cac:BillingReference>`
    : "";
  const note = advance
    ? d.orderLines?.map((l) => l.quantity + " × " + l.label).join(", ")
    : d.original?.reason;
  if (advance && (!note || doc.appliedCents !== doc.grossCents))
    throw Error("Check advance");
  let payment = "";
  if (!credit && balance > 0) {
    const transfer = d.payment === "transfer";
    if (
      transfer &&
      (!account || !/^SK\d{22}$/.test(account) || !isValidIBAN(account))
    )
      throw Error("Check bank details");
    const paymentRef = transfer
      ? `<cbc:PaymentID>${d.reference}</cbc:PaymentID><cac:PayeeFinancialAccount><cbc:ID>${account}</cbc:ID></cac:PayeeFinancialAccount>`
      : "";
    payment = `<cac:PaymentMeans><cbc:PaymentMeansCode>${transfer ? "30" : "ZZZ"}</cbc:PaymentMeansCode>${paymentRef}</cac:PaymentMeans><cac:PaymentTerms><cbc:Note>${transfer ? "Bankový prevod · VS " + d.reference : "Dobierka"}</cbc:Note></cac:PaymentTerms>`;
  }
  const taxDate = `<cbc:TaxPointDate>${escape(doc.supplyDate)}</cbc:TaxPointDate>`;
  const payload = `<?xml version="1.0" encoding="UTF-8"?>
<${name} xmlns="${base}${name}-2" xmlns:cac="${base}CommonAggregateComponents-2" xmlns:cbc="${base}CommonBasicComponents-2">
<cbc:CustomizationID>${custom}</cbc:CustomizationID>
<cbc:ProfileID>${process}</cbc:ProfileID>
<cbc:ID>${doc.number}</cbc:ID>
<cbc:IssueDate>${escape(doc.issueDate)}</cbc:IssueDate>
${credit ? taxDate : ""}
<cbc:${name}TypeCode>${credit ? 381 : advance ? 388 : 380}</cbc:${name}TypeCode>
${note ? `<cbc:Note>${escape(note)}</cbc:Note>` : ""}
${credit ? "" : taxDate}
<cbc:DocumentCurrencyCode>EUR</cbc:DocumentCurrencyCode>
<cbc:BuyerReference>${d.reference}</cbc:BuyerReference>
${ref}
<cac:AccountingSupplierParty>${party(seller)}</cac:AccountingSupplierParty>
<cac:AccountingCustomerParty>${party(buyer)}</cac:AccountingCustomerParty>
${payment}
<cac:TaxTotal>${amount("TaxAmount", tax)}
<cac:TaxSubtotal>${amount("TaxableAmount", net)}${amount("TaxAmount", tax)}
<cac:TaxCategory>${category}</cac:TaxCategory></cac:TaxSubtotal></cac:TaxTotal>
<cac:LegalMonetaryTotal>${amount("LineExtensionAmount", net)}${amount("TaxExclusiveAmount", net)}${amount("TaxInclusiveAmount", net + tax)}${paid ? amount("PrepaidAmount", paid) : ""}${amount("PayableAmount", balance)}</cac:LegalMonetaryTotal>
${lines.join("\n")}
</${name}>`;
  return {
    payload,
    documentTypeId: documentType(credit),
    sender,
    receiver: "0245:" + buyer.taxId,
  };
}
