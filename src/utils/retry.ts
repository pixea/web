export const delays = [400, 1200];

export async function retry<T>(request: () => Promise<T>) {
  for (const delay of delays) {
    try {
      return await request();
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") throw error;
      const response = error instanceof Error ? error.cause : undefined;
      const status =
        response instanceof Response
          ? response.status
          : (error as { source?: XMLHttpRequest })?.source?.status;
      if (status && status < 500 && status !== 408 && status !== 429)
        throw error;
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
  return request();
}
