export function deadlineLabel(expiresAt: number | null, locale: string) {
  if (!expiresAt) return null;
  const sk = locale === "sk";
  const date = new Date(expiresAt).toLocaleString(sk ? "sk-SK" : "en-GB", {
    timeZone: "Europe/Bratislava",
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "short",
  });
  return (sk ? "Platí do " : "Available until ") + date;
}
