import { isSEPACountry, isValidIBAN } from "ibantools";
import { DateTime } from "luxon";
import { SaxesParser } from "saxes";
import { z } from "zod";

export const recipient = z.strictObject({
  verified: z.literal(true),
  beneficiary: z
    .string()
    .trim()
    .normalize()
    .max(35)
    .regex(/^[\p{L}\d .,'&()+/-]+$/u)
    .regex(/\p{L}/u),
  iban: z
    .string()
    .max(50)
    .transform((s) => s.replace(/ /g, "").toUpperCase())
    .refine(
      (s) =>
        isSEPACountry(s.slice(0, 2)) && isValidIBAN(s, { allowQRIBAN: false }),
    ),
});

type Payment = {
  iban: string;
  beneficiary: string;
  number: string;
  cents: number;
  reference: string;
};

export function file(from: string, payment: Payment, now: number) {
  const { iban, beneficiary, number, cents, reference } = payment;
  if (
    !/^SK\d{2}83300{6}\d{10}$/.test(from) ||
    from === iban ||
    !recipient.safeParse({ iban, beneficiary, verified: true }).success ||
    !/^PX-D-\d{4}-\d{6}$/.test(number) ||
    !/^\d{10}$/.test(reference) ||
    !Number.isSafeInteger(cents) ||
    cents <= 0 ||
    cents > 5000000
  )
    throw Error("Invalid refund");
  const name = beneficiary
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
  const date = DateTime.fromMillis(now, {
    zone: "Europe/Bratislava",
  }).toISODate();
  if (!date) throw Error("Invalid bank date");
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<Import><Orders><T2Transaction>
<accountFrom>${from.slice(-10).replace(/^0+/, "")}</accountFrom>
<currency>EUR</currency><amount>${(cents / 100).toFixed(2)}</amount>
<accountTo>${iban}</accountTo><vs>${reference}</vs><date>${date}</date>
<comment>Pixea ${number}</comment><benefName>${name}</benefName>
<remittanceInfo1>Pixea ${number}</remittanceInfo1><paymentType>431008</paymentType>
</T2Transaction></Orders></Import>`;
  return new Blob([xml], { type: "application/xml" });
}

export function parseResult(xml: string, cents: number) {
  const values = new Map<string, string>();
  const stack: string[] = [];
  const fail = () => {
    throw Error("Check import in Fio");
  };
  if (xml.length > 65536) fail();
  const parser = new SaxesParser();
  parser.on("doctype", fail);
  parser.on("cdata", fail);
  parser.on("opentag", (tag) => {
    stack.push(tag.name);
    if (
      stack[0] !== "responseImport" ||
      stack.length > 8 ||
      (tag.attributes.status && tag.attributes.status !== "ok") ||
      (tag.attributes.errorCode && tag.attributes.errorCode !== "0")
    )
      fail();
    if (stack.length === 2 && !["result", "ordersDetails"].includes(tag.name))
      fail();
    if (
      stack
        .slice(0, -1)
        .some((name) =>
          ["errorCode", "idInstruction", "status", "sumDebet"].includes(name),
        )
    )
      fail();
    if (tag.name === "sum" && tag.attributes.id && tag.attributes.id !== "EUR")
      fail();
    const path = stack.join("/");
    if (
      path === "responseImport/result" ||
      path === "responseImport/result/sums/sum/sumDebet" ||
      (stack.length === 3 &&
        stack[1] === "result" &&
        ["errorCode", "idInstruction", "status"].includes(tag.name))
    ) {
      if (values.has(tag.name)) fail();
      values.set(tag.name, "");
    }
  });
  parser.on("text", (s) => {
    const name = stack.at(-1)!;
    if (values.has(name)) values.set(name, values.get(name) + s);
  });
  parser.on("closetag", () => {
    stack.pop();
  });
  parser.write(xml).close();
  const id = values.get("idInstruction")?.trim(),
    debit = values.get("sumDebet")?.trim();
  if (
    values.get("errorCode")?.trim() !== "0" ||
    values.get("status")?.trim() !== "ok" ||
    !id ||
    !/^[1-9]\d{0,19}$/.test(id) ||
    (debit !== undefined &&
      (!/^\d+(\.\d{1,2})?$/.test(debit) ||
        Math.round(Number(debit) * 100) !== cents))
  )
    throw Error("Check import in Fio");
  return id;
}

export async function upload(
  token: string,
  body: Blob,
  cents: number,
  send: typeof fetch,
) {
  const data = new FormData();
  data.set("token", token);
  data.set("type", "xml");
  data.set("lng", "sk");
  data.set("file", body, "payment.xml");
  const response = await send("https://fioapi.fio.cz/v1/rest/import/", {
    method: "POST",
    body: data,
    redirect: "manual",
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw Error("Check import in Fio");
  return parseResult(await response.text(), cents);
}
