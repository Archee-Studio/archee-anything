"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { QrCodeSvg } from "@/components/QrCodeSvg";
import { SEAL_RECORDS, loadSealKeyRegistry, verifySealById } from "@/lib/seal";
import type { SealVerificationState } from "@/types";

export function SealVerificationSheet({ state }: { state: SealVerificationState }) {
  const switcher = (
    <div className="seal-switcher no-print">
      {SEAL_RECORDS.map((entry) => {
        const active = state.status !== "not_found" && state.seal.sealId === entry.sealId;
        return (
          <Link
            key={entry.sealId}
            className={`chip${active ? " on" : ""}`}
            href={`/s/${encodeURIComponent(entry.sealId)}`}
          >
            {entry.sealId}
          </Link>
        );
      })}
    </div>
  );

  if (state.status === "not_found") {
    return (
      <>
        {switcher}
        <section className="seal-sheet" data-seal-status="not_found">
          <span className="seal-badge seal-badge-danger">NOT FOUND</span>
          <h1>Seal {state.sealId} is not registered</h1>
          <p>
            No signed Merkle certificate matches this seal identifier in the Archee public registry.
          </p>
          <div className="action-row no-print">
            <Link className="btn" href="/parts">
              Back to Part Catalog
            </Link>
          </div>
        </section>
      </>
    );
  }

  const { seal } = state;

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

  return (
    <>
      {switcher}
      <section className="seal-sheet" data-seal-status={state.status}>
        <div className="seal-top">
          <div>
            <div className="badge-row">
              <span className={`seal-badge ${badgeClass}`}>{badgeText}</span>
              {state.status === "verified" || state.status === "revoked" ? (
                state.freshness.kind === "current" ? (
                  <span className="seal-badge seal-badge-verified">
                    CURRENT · rev {state.freshness.revision}
                  </span>
                ) : (
                  <span className="seal-badge seal-badge-warn">
                    SUPERSEDED · rev {state.freshness.revision} of {state.freshness.latestRevision}
                  </span>
                )
              ) : null}
            </div>
            <h1>{seal.partTitle}</h1>
            <p className="wb-sub">
              Seal {seal.sealId} · verified against /.well-known/archee-seal-keys.json
            </p>
          </div>
          <div className="qr-box">
            <QrCodeSvg value={state.canonicalUrl} pixelSize={160} />
          </div>
        </div>

        <dl className="seal-kv">
          <dt>Part Slug</dt>
          <dd>
            <Link href={`/parts/${encodeURIComponent(seal.partSlug)}`}>{seal.partSlug}</Link>
          </dd>
          <dt>Merkle Root</dt>
          <dd>
            <code>{seal.merkleRoot}</code>
          </dd>
          <dt>Signing Key</dt>
          <dd>
            <code>{seal.kid}</code>
          </dd>
          <dt>Issued At</dt>
          <dd>{seal.issuedAt}</dd>
          <dt>Revision</dt>
          <dd>
            rev {seal.revision} (latest: rev {seal.latestRevision})
          </dd>
          <dt>Verify URL</dt>
          <dd>
            <code>{state.canonicalUrl}</code>
          </dd>
        </dl>

        <h2 className="wb-title">Deterministic Proof Witnesses</h2>
        <ul className="checks-list">
          {seal.witnesses.map((witness) => (
            <li
              key={witness.code}
              className={`check-item check-${
                witness.status === "pass" ? "pass" : witness.status === "warn" ? "warn" : "error"
              }`}
            >
              {witness.code} · {witness.label}
            </li>
          ))}
        </ul>

        <div className="action-row no-print">
          <button
            className="btn btn-primary"
            type="button"
            onClick={() => {
              window.print();
            }}
          >
            Print Title-Block QR
          </button>
          <Link className="btn" href={`/parts/${encodeURIComponent(seal.partSlug)}`}>
            Remix Part
          </Link>
          <Link className="btn" href="/parts">
            ISO/DIN Catalog
          </Link>
        </div>
      </section>
    </>
  );
}

export function SealView({ sealId }: { sealId: string }) {
  const [state, setState] = useState<SealVerificationState | null>(null);

  useEffect(() => {
    let active = true;
    setState(null);
    void (async () => {
      const registry = await loadSealKeyRegistry();
      const verified = await verifySealById(sealId, registry);
      if (active) setState(verified);
    })();
    return () => {
      active = false;
    };
  }, [sealId]);

  if (!state) {
    return (
      <section className="seal-sheet" data-seal-status="loading">
        <span className="seal-badge seal-badge-warn">VERIFYING Ed25519…</span>
        <h1>Checking Seal {sealId}</h1>
        <p className="wb-sub">Fetching /.well-known/archee-seal-keys.json</p>
      </section>
    );
  }

  return <SealVerificationSheet state={state} />;
}
