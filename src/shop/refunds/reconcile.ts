type Debit = {
  id: string;
  cents: number;
  currency: string;
  reference: string | null;
  dayEnd: string;
  refund?: { number: string; iban: string };
};

export async function reconcileRefunds(db: D1Database, entries: Debit[]) {
  const proofs = entries.filter(
    (e) => e.cents < 0 && e.currency === "EUR" && e.reference && e.refund,
  );
  if (!proofs.length) return;
  const seen = new Set<string>(),
    duplicates = new Set<string>();
  for (const entry of proofs) {
    const number = entry.refund!.number;
    if (seen.has(number)) duplicates.add(number);
    seen.add(number);
  }
  for (let index = 0; index < proofs.length; index += 30) {
    const writes = proofs.slice(index, index + 30).flatMap((entry) => {
      const { iban, number } = entry.refund!;
      if (duplicates.has(number)) return [];
      const movement = "fio:" + entry.id;
      return [
        db
          .prepare(
            `UPDATE refundDraft SET status='settled',settledId=?
          WHERE status IN ('pending','review','submitting') AND submittedAt<=? AND iban=? AND cents=?
          AND settledId IS NULL AND creditId IN (
            SELECT i.id FROM invoice i JOIN "order" o ON o.id=i.orderId
            JOIN bankMovement m ON m.orderId=o.id AND m.reference=o.reference
            WHERE i.number=? AND i.kind='correction' AND m.id=? AND m.source='fio'
            AND o.id=refundDraft.orderId AND o.reference=? AND m.reason='reversal'
            AND m.reviewed IS NULL AND m.cents=-refundDraft.cents AND m.currency='EUR'
          )`,
          )
          .bind(
            movement,
            entry.dayEnd,
            iban,
            -entry.cents,
            number,
            movement,
            entry.reference,
          ),
        db
          .prepare(
            `UPDATE bankMovement SET reason='refund',reviewed=?,reviewer='fio',decision=?
          WHERE id=? AND changes()=1`,
          )
          .bind(new Date().toISOString(), number, movement),
      ];
    });
    if (writes.length) await db.batch(writes);
  }
}
