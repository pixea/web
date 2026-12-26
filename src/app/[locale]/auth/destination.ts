export function destination(value: unknown, locale: string) {
  const fallback = `/${locale}/auth`;
  if (typeof value !== "string" || !value.startsWith(`/${locale}/`)) {
    return fallback;
  }
  const url = new URL(value, "https://local.invalid");
  if (!url.pathname.startsWith(`/${locale}/`)) return fallback;
  return url.pathname + url.search + url.hash;
}
