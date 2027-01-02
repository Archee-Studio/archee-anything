const DEFAULT_API_BASE = "https://api.archee.studio";

export function isAllowedApiBase(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === "https:") return true;
    return (
      parsed.protocol === "http:" &&
      (parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost")
    );
  } catch {
    return false;
  }
}

export function getApiBase(): string {
  const configured =
    typeof process !== "undefined"
      ? (process.env.NEXT_PUBLIC_API_BASE ?? process.env.VITE_API_BASE)
      : undefined;
  const trimmed = typeof configured === "string" ? configured.trim().replace(/\/+$/, "") : "";
  if (trimmed.length > 0 && isAllowedApiBase(trimmed)) {
    return trimmed;
  }
  return DEFAULT_API_BASE;
}

export function getCfBeaconToken(): string {
  const envToken =
    typeof process !== "undefined"
      ? (process.env.NEXT_PUBLIC_CF_BEACON_TOKEN ?? process.env.VITE_CF_BEACON_TOKEN)
      : undefined;
  return typeof envToken === "string" ? envToken.trim() : "";
}

export function sanitizeHeaderToken(raw: string | undefined): string {
  if (!raw) return "";
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (/[\r\n\0\s]/.test(trimmed)) {
    throw new Error("Access token contains invalid whitespace or control characters.");
  }
  return trimmed;
}

export function redactSecret(message: string, secret: string): string {
  if (!secret) return message;
  return message.replaceAll(secret, "[redacted]");
}
