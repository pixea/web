import getDb from "@/db";

export type Method = "totp" | "passkey";
export type Proof = Method | "recovery";
export type Status = {
  admin: boolean;
  fresh: boolean;
  enrolled: boolean;
  factors: { id: string; kind: Method; created: number }[];
  remaining: number;
};

export function isProof(method?: string | null): method is Proof {
  return method === "passkey" || method === "totp" || method === "recovery";
}

// Applied to both browser sessions and OAuth grants, including pre-rollout
// grants and users promoted while signed in. Enrollment revokes prior proofs.
export async function requiresProof(
  id: string,
  admin: boolean,
  method?: string | null,
) {
  if (isProof(method)) return false;
  return (
    admin ||
    !!(await getDb()
      .$client.prepare("SELECT 1 FROM mfaFactor WHERE userId=? LIMIT 1")
      .bind(id)
      .first())
  );
}
