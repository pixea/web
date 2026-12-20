import type { Body, Meta, Uppy } from "@uppy/core";

const delays = [500, 1500];
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Space out retries during brief outages. Uppy keeps completed files intact.
export async function uploadWithRetry<M extends Meta, B extends Body>(
  uppy: Uppy<M, B>,
) {
  let result = await uppy.upload();
  for (const delay of delays) {
    if (!result?.failed?.length) break;
    await wait(delay);
    result = await uppy.retryAll();
  }
  return result;
}

// The write may already have succeeded. Reuse the same photo ID and R2 key.
export async function retryAttachment(attach: () => Promise<void>) {
  for (const delay of delays) {
    try {
      return await attach();
    } catch {
      await wait(delay);
    }
  }
  await attach();
}
