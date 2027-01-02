import { escapeHtml } from "../lib/html";
import { renderQrSvg } from "../lib/qr";
import { SEAL_RECORDS, loadSealKeyRegistry, verifySealById } from "../lib/seal";
import type { SealVerificationState } from "../types";

export function renderSealVerificationHtml(state: SealVerificationState): string {
  const switcher = SEAL_RECORDS.map((entry) => {
    const active = state.status !== "not_found" && state.seal.sealId === entry.sealId ? " on" : "";
    return `<a class="chip${active}" href="/s/${escapeHtml(entry.sealId)}" data-nav="seal" data-seal="${escapeHtml(entry.sealId)}">${escapeHtml(entry.sealId)}</a>`;
  }).join("");

  if (state.status === "not_found") {
    return `
      <div class="seal-switcher no-print">${switcher}</div>
      <section class="seal-sheet" data-seal-status="not_found">
        <span class="seal-badge seal-badge-danger">NOT FOUND</span>
        <h1>Seal ${escapeHtml(state.sealId)} is not registered</h1>
        <p>No signed Merkle certificate matches this seal identifier in the Archee public registry.</p>
        <div class="action-row no-print">
          <a class="btn" href="/parts" data-nav="parts">Back to Part Catalog</a>
        </div>
      </section>
    `;
  }

  const seal = state.seal;
  const qrSvg = renderQrSvg(state.canonicalUrl, 160);

  let badgeClass = "seal-badge-verified";
  let badgeText = "VERIFIED · Ed25519";
  if (state.status === "revoked") {
    badgeClass = "seal-badge-warn";
    badgeText = "KEY REVOKED · HISTORICAL SIGNATURE";
  } else if (state.status === "invalid_signature") {
    badgeClass = "seal-badge-danger";
    badgeText = "INVALID SIGNATURE · TAMPER DETECTED";
  } else if (state.status === "unknown_key") {
    badgeClass = "seal-badge-danger";
    badgeText = "UNKNOWN SIGNING KEY";
  }

  let freshnessHtml = "";
  if (state.status === "verified" || state.status === "revoked") {
    if (state.freshness.kind === "current") {
      freshnessHtml = `<span class="seal-badge seal-badge-verified">CURRENT · rev ${state.freshness.revision}</span>`;
    } else {
      freshnessHtml = `<span class="seal-badge seal-badge-warn">SUPERSEDED · rev ${state.freshness.revision} of ${state.freshness.latestRevision}</span>`;
    }
  }

  const witnessItems = seal.witnesses
    .map(
      (w) =>
        `<li class="check-item check-${w.status === "pass" ? "pass" : w.status === "warn" ? "warn" : "error"}">${escapeHtml(w.code)} · ${escapeHtml(w.label)}</li>`,
    )
    .join("");

  return `
    <div class="seal-switcher no-print">${switcher}</div>
    <section class="seal-sheet" data-seal-status="${state.status}">
      <div class="seal-top">
        <div>
          <div class="badge-row">
            <span class="seal-badge ${badgeClass}">${badgeText}</span>
            ${freshnessHtml}
          </div>
          <h1>${escapeHtml(seal.partTitle)}</h1>
          <p class="wb-sub">Seal ${escapeHtml(seal.sealId)} · verified against /.well-known/archee-seal-keys.json</p>
        </div>
        <div class="qr-box">${qrSvg}</div>
      </div>

      <dl class="seal-kv">
        <dt>Part Slug</dt>
        <dd><a href="/parts/${escapeHtml(seal.partSlug)}" data-nav="part" data-slug="${escapeHtml(seal.partSlug)}">${escapeHtml(seal.partSlug)}</a></dd>
        <dt>Merkle Root</dt>
        <dd><code>${escapeHtml(seal.merkleRoot)}</code></dd>
        <dt>Signing Key</dt>
        <dd><code>${escapeHtml(seal.kid)}</code></dd>
        <dt>Issued At</dt>
        <dd>${escapeHtml(seal.issuedAt)}</dd>
        <dt>Revision</dt>
        <dd>rev ${seal.revision} (latest: rev ${seal.latestRevision})</dd>
        <dt>Verify URL</dt>
        <dd><code>${escapeHtml(state.canonicalUrl)}</code></dd>
      </dl>

      <h2 class="wb-title">Deterministic Proof Witnesses</h2>
      <ul class="checks-list">${witnessItems}</ul>

      <div class="action-row no-print">
        <button class="btn btn-primary" type="button" data-action="print-seal">Print Title-Block QR</button>
        <a class="btn" href="/parts/${escapeHtml(seal.partSlug)}" data-nav="part" data-slug="${escapeHtml(seal.partSlug)}">Remix Part</a>
        <a class="btn" href="/parts" data-nav="parts">ISO/DIN Catalog</a>
      </div>
    </section>
  `;
}

export function renderSealView(
  main: HTMLElement,
  sealId: string,
  verifyTokenRef: { value: number },
): void {
  const token = ++verifyTokenRef.value;
  main.innerHTML = `
    <section class="seal-sheet" data-seal-status="loading">
      <span class="seal-badge seal-badge-warn">VERIFYING Ed25519…</span>
      <h1>Checking Seal ${escapeHtml(sealId)}</h1>
      <p class="wb-sub">Fetching /.well-known/archee-seal-keys.json</p>
    </section>
  `;

  void (async () => {
    const registry = await loadSealKeyRegistry();
    const state = await verifySealById(sealId, registry);
    if (token !== verifyTokenRef.value) return;
    main.innerHTML = renderSealVerificationHtml(state);
  })();
}
