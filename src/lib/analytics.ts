import { getCfBeaconToken } from "./env";

const BEACON_URL = "https://static.cloudflareinsights.com/beacon.min.js";

export function readBeaconToken(doc: Document): string {
  const envToken = getCfBeaconToken();
  if (envToken.length > 0) {
    return envToken;
  }
  const meta = doc.querySelector('meta[name="cf-beacon-token"]');
  return meta?.getAttribute("content")?.trim() ?? "";
}

export function mountCloudflareAnalytics(doc: Document): boolean {
  const token = readBeaconToken(doc);
  if (!token) return false;
  if (doc.querySelector('script[data-archee-cf-beacon="1"]')) return true;
  const script = doc.createElement("script");
  script.defer = true;
  script.src = BEACON_URL;
  script.setAttribute("data-cf-beacon", JSON.stringify({ token }));
  script.setAttribute("data-archee-cf-beacon", "1");
  doc.head.appendChild(script);
  return true;
}
