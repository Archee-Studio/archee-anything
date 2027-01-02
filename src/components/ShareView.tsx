"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { ArclCodeBlock } from "@/components/ArclCodeBlock";
import { triggerFileDownload } from "@/lib/exporters";

const SAMPLE_ARCL = `record "your-handle/my-bracket" "1.0.0"
  license  "CERN-OHL-P-2.0"
  tier     "arc"
  standard "ISO 2768-m"
  material "6061-T6 Aluminum"

part mounting_bracket "Motor Mounting Bracket" {
  param width_mm  : mm = 64.0
  param height_mm : mm = 48.0
  param thick_mm  : mm = 6.0

  port nema17_face = "flange:NEMA17"
  extrude solid(length = thick_mm)
  export dxf, step, bom
}`;

export function ShareView() {
  const [handle, setHandle] = useState("your-handle/my-bracket");
  const [license, setLicense] = useState("CERN-OHL-P-2.0");
  const [visibility, setVisibility] = useState("public");
  const [source, setSource] = useState(SAMPLE_ARCL);
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) clearTimeout(timerRef.current);
    };
  }, []);

  const trimmedHandle = handle.trim() || "your-handle/my-bracket";
  const cliCommand = `archee push ${trimmedHandle} ./rec --license ${license} --visibility ${visibility}`;

  const handleDownload = (): void => {
    const slug = (trimmedHandle.split("/")[1] ?? "design").replaceAll(/[^a-zA-Z0-9_-]/g, "-");
    triggerFileDownload(`${slug}.arcl`, source, "text/plain;charset=utf-8");
  };

  const handleCopyCli = (): void => {
    if (navigator.clipboard && cliCommand) {
      void navigator.clipboard.writeText(cliCommand);
    }
    setCopied(true);
    if (timerRef.current !== null) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      setCopied(false);
    }, 1500);
  };

  return (
    <>
      <section className="page-hero">
        <div>
          <div className="page-kicker">Publish to Archee Anything</div>
          <h1>Share a mechanical design</h1>
          <p className="page-lead">
            Draft and preview your .arcl source code locally, pick an SPDX license and visibility,
            then publish with Archee Studio or CLI.
          </p>
        </div>
        <div className="page-hero-actions">
          <a
            className="btn primary"
            href="https://studio.archee.studio"
            target="_blank"
            rel="noopener noreferrer"
          >
            Open Archee Studio ↗
          </a>
          <Link className="btn" href="/explore">
            ← Explore
          </Link>
        </div>
      </section>

      <section className="share-layout">
        <div className="specs-card">
          <h3>Draft Metadata</h3>
          <label className="field-stack">
            <span>Repository handle</span>
            <input
              type="text"
              className="search-input"
              value={handle}
              onChange={(event) => setHandle(event.target.value)}
            />
          </label>
          <div className="share-row">
            <label className="field-stack">
              <span>License (SPDX)</span>
              <select
                className="search-input"
                value={license}
                onChange={(event) => setLicense(event.target.value)}
              >
                <option value="CERN-OHL-P-2.0">CERN-OHL-P-2.0</option>
                <option value="MIT">MIT</option>
                <option value="Apache-2.0">Apache-2.0</option>
                <option value="CC-BY-4.0">CC-BY-4.0</option>
              </select>
            </label>
            <label className="field-stack">
              <span>Visibility</span>
              <select
                className="search-input"
                value={visibility}
                onChange={(event) => setVisibility(event.target.value)}
              >
                <option value="public">public — open gallery</option>
                <option value="unlisted">unlisted — link-only review</option>
                <option value="private">private — Studio team only</option>
              </select>
            </label>
          </div>
          <label className="field-stack">
            <span>.arcl Source</span>
            <textarea
              className="arcl-editor"
              rows={13}
              spellCheck={false}
              value={source}
              onChange={(event) => setSource(event.target.value)}
            />
          </label>
          <div className="action-row">
            <button type="button" className="btn btn-sm" onClick={handleDownload}>
              Download .arcl
            </button>
            <button type="button" className="btn btn-sm" onClick={handleCopyCli}>
              {copied ? "Copied ✓" : "Copy CLI command"}
            </button>
          </div>
          <pre className="code-block cli-block">{cliCommand}</pre>
        </div>

        <div className="code-panel">
          <div className="repo-canvas-head">
            <span>Live highlighted preview</span>
            <span className="tier-badge tier-arc">{visibility}</span>
          </div>
          <ArclCodeBlock source={source} />
        </div>
      </section>
    </>
  );
}
