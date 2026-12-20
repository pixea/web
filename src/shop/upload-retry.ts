// R2 writes are immutable. Retry failed transfers only, then attach the same
// photo ID and storage key if the first acknowledgement was lost.
export async function retryAttachment(attach: () => Promise<void>) {
  try {
    await attach();
  } catch {
    await new Promise((resolve) => setTimeout(resolve, 500));
    await attach();
  }
}
