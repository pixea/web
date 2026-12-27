import { checkedDocument, type Document } from "./document.ts";

type Attempt = { key: string; content: string; attempt: number };
type Record = Attempt & {
  state: "pending" | "rejected" | "accepted";
  receipt?: string;
};

// In-memory rehearsal only. No provider format, credentials or transport.
export function localDelivery() {
  const history = new Map<string, Record[]>();
  const numbers = new Map<string, string>();
  return {
    prepare(input: Document): Attempt | undefined {
      const doc = checkedDocument(input);
      if (!doc.number) return;
      const key = doc.seller.id + ":" + doc.number;
      const event = doc.seller.id + ":" + doc.event;
      if (numbers.has(event) && numbers.get(event) !== doc.number)
        throw Error("Changed delivery number");
      const content = JSON.stringify(doc);
      const attempts = history.get(key) ?? [];
      const previous = attempts.at(-1);
      if (previous && previous.content !== content)
        throw Error("Changed delivery record");
      if (
        doc.deliveryReview === "outside" ||
        (previous && previous.state !== "rejected")
      )
        return;
      const attempt = { key, content, attempt: attempts.length + 1 };
      attempts.push({ ...attempt, state: "pending" });
      numbers.set(event, doc.number);
      history.set(key, attempts);
      return attempt;
    },
    record(item: Attempt, state: "accepted" | "rejected", receipt?: string) {
      const latest = history.get(item.key)?.at(-1);
      if (
        !latest ||
        latest.state !== "pending" ||
        latest.content !== item.content ||
        latest.attempt !== item.attempt
      )
        return false;
      if (state !== "accepted" && state !== "rejected")
        throw Error("Unknown delivery state");
      if (
        state === "accepted"
          ? !receipt?.startsWith("TEST-")
          : receipt !== undefined
      )
        throw Error("Expected evidence for synthetic acceptance only");
      latest.state = state;
      latest.receipt = receipt;
      return true;
    },
    receipt(key: string) {
      return history.get(key)?.at(-1)?.receipt;
    },
  };
}
