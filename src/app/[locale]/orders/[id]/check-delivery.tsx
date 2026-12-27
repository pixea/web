"use client";
import { useEffect } from "react";

export default function CheckDelivery({
  verify,
}: {
  verify: () => Promise<void>;
}) {
  useEffect(() => {
    void verify();
  }, [verify]);
  return null;
}
