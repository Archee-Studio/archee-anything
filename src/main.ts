import "./styles.css";

import { mountAnythingApp } from "./app";
import { mountCloudflareAnalytics } from "./lib/analytics";

const CHUNK_RETRY_KEY = "anything_chunk_reload_retry";

function installChunkSelfHeal(): void {
  window.addEventListener("vite:preloadError", () => {
    try {
      if (!window.sessionStorage.getItem(CHUNK_RETRY_KEY)) {
        window.sessionStorage.setItem(CHUNK_RETRY_KEY, "1");
        window.location.reload();
      }
    } catch {}
  });
}

installChunkSelfHeal();
mountCloudflareAnalytics(document);

const root = document.getElementById("app");
if (root) {
  mountAnythingApp(root);
  try {
    window.sessionStorage.removeItem(CHUNK_RETRY_KEY);
  } catch {}
}
