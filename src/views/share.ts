import { renderArclCodeHtml } from "../lib/arcl";
import { triggerFileDownload } from "../lib/exporters";
import { escapeHtml } from "../lib/html";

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

export function renderShareView(main: HTMLElement): void {
  main.innerHTML = `
    <section class="page-hero">
      <div>
        <div class="page-kicker">Publish to Archee Anything</div>
        <h1>Share a mechanical design</h1>
        <p class="page-lead">Draft and preview your .arcl source code locally, pick an SPDX license and visibility, then publish with Archee Studio or CLI.</p>
      </div>
      <div class="page-hero-actions">
        <a class="btn primary" href="https://studio.archee.studio" target="_blank" rel="noopener noreferrer">Open Archee Studio ↗</a>
        <a class="btn" href="/explore" data-nav="explore">← Explore</a>
      </div>
    </section>

    <section class="share-layout">
      <div class="specs-card">
        <h3>Draft Metadata</h3>
        <label class="field-stack">
          <span>Repository handle</span>
          <input type="text" class="search-input" data-role="share-handle" value="your-handle/my-bracket" />
        </label>
        <div class="share-row">
          <label class="field-stack">
            <span>License (SPDX)</span>
            <select class="search-input" data-role="share-license">
              <option value="CERN-OHL-P-2.0">CERN-OHL-P-2.0</option>
              <option value="MIT">MIT</option>
              <option value="Apache-2.0">Apache-2.0</option>
              <option value="CC-BY-4.0">CC-BY-4.0</option>
            </select>
          </label>
          <label class="field-stack">
            <span>Visibility</span>
            <select class="search-input" data-role="share-visibility">
              <option value="public">public — open gallery</option>
              <option value="unlisted">unlisted — link-only review</option>
              <option value="private">private — Studio team only</option>
            </select>
          </label>
        </div>
        <label class="field-stack">
          <span>.arcl Source</span>
          <textarea class="arcl-editor" data-role="share-source" rows="13" spellcheck="false">${escapeHtml(SAMPLE_ARCL)}</textarea>
        </label>
        <div class="action-row">
          <button type="button" class="btn btn-sm" data-action="download-draft">Download .arcl</button>
          <button type="button" class="btn btn-sm" data-action="copy-cli">Copy CLI command</button>
        </div>
        <pre class="code-block cli-block" data-role="cli-preview"></pre>
      </div>

      <div class="code-panel">
        <div class="repo-canvas-head">
          <span>Live highlighted preview</span>
          <span class="tier-badge tier-arc" data-role="preview-vis">public</span>
        </div>
        <pre class="code-block" data-role="share-preview">${renderArclCodeHtml(SAMPLE_ARCL)}</pre>
      </div>
    </section>
  `;

  const handleInput = main.querySelector<HTMLInputElement>('[data-role="share-handle"]');
  const licenseSelect = main.querySelector<HTMLSelectElement>('[data-role="share-license"]');
  const visSelect = main.querySelector<HTMLSelectElement>('[data-role="share-visibility"]');
  const sourceArea = main.querySelector<HTMLTextAreaElement>('[data-role="share-source"]');
  const preview = main.querySelector<HTMLElement>('[data-role="share-preview"]');
  const visBadge = main.querySelector<HTMLElement>('[data-role="preview-vis"]');
  const cliPreview = main.querySelector<HTMLElement>('[data-role="cli-preview"]');

  const sync = (): void => {
    const handle = handleInput?.value.trim() || "your-handle/my-bracket";
    const license = licenseSelect?.value || "CERN-OHL-P-2.0";
    const visibility = visSelect?.value || "public";
    const source = sourceArea?.value ?? SAMPLE_ARCL;
    if (preview) preview.innerHTML = renderArclCodeHtml(source);
    if (visBadge) visBadge.textContent = visibility;
    if (cliPreview) {
      cliPreview.textContent = `archee push ${handle} ./rec --license ${license} --visibility ${visibility}`;
    }
  };

  handleInput?.addEventListener("input", sync);
  licenseSelect?.addEventListener("change", sync);
  visSelect?.addEventListener("change", sync);
  sourceArea?.addEventListener("input", sync);
  sync();

  main
    .querySelector<HTMLButtonElement>('button[data-action="download-draft"]')
    ?.addEventListener("click", () => {
      const slug = (handleInput?.value.split("/")[1] ?? "design").replaceAll(
        /[^a-zA-Z0-9_-]/g,
        "-",
      );
      triggerFileDownload(
        `${slug}.arcl`,
        sourceArea?.value ?? SAMPLE_ARCL,
        "text/plain;charset=utf-8",
      );
    });

  const copyBtn = main.querySelector<HTMLButtonElement>('button[data-action="copy-cli"]');
  copyBtn?.addEventListener("click", () => {
    const cmd = cliPreview?.textContent ?? "";
    if (navigator.clipboard && cmd) {
      void navigator.clipboard.writeText(cmd);
    }
    copyBtn.textContent = "Copied ✓";
    setTimeout(() => {
      copyBtn.textContent = "Copy CLI command";
    }, 1500);
  });
}
