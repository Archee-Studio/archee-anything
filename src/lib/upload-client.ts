import type { CopyrightPolicy, CourseVisibility } from "../types";

export type UploadSubjectCode = string;

export const MAX_ANYTHING_UPLOAD_BYTES = 50 * 1024 * 1024;
export const SUPPORTED_ANYTHING_EXTENSIONS = [
  "pdf",
  "docx",
  "doc",
  "png",
  "jpg",
  "jpeg",
  "webp",
  "gif",
  "svg",
  "html",
  "htm",
  "md",
  "txt",
  "csv",
  "dxf",
  "dwg",
  "step",
  "stp",
  "c",
  "h",
  "zip",
] as const;

export interface PresignAnythingUploadPayload {
  filename: string;
  content_type?: string;
  size_bytes: number;
  subject_code?: UploadSubjectCode;
  visibility: CourseVisibility;
  copyright_policy: {
    owner_label: string;
    source_origin: string;
    redistributable: boolean;
    takedown_requested: boolean;
  };
}

export interface PresignAnythingUploadResult {
  upload_id: string;
  object_key: string;
  bucket: string;
  upload_url: string;
  expires_in_secs: number;
  max_bytes: number;
  kind: string;
  visibility: CourseVisibility;
}

export interface AnythingUploadResult {
  id: string;
  filename: string;
  size_bytes: number;
  kind: string;
  visibility: CourseVisibility;
  public_bundle_allowed: boolean;
  status: string;
}

export function validateClientUploadFile(filename: string, sizeBytes: number): string | null {
  const trimmed = filename.trim();
  if (!trimmed) return "Tên tệp không được để trống.";
  const lastDot = trimmed.lastIndexOf(".");
  if (lastDot <= 0 || lastDot >= trimmed.length - 1) {
    return "Định dạng .? chưa được hỗ trợ (hỗ trợ PDF, DOCX, ảnh đề thi, HTML, DXF/STEP, C).";
  }
  const ext = trimmed.slice(lastDot + 1).toLowerCase();
  if (!(SUPPORTED_ANYTHING_EXTENSIONS as readonly string[]).includes(ext)) {
    return `Định dạng .${ext || "?"} chưa được hỗ trợ (hỗ trợ PDF, DOCX, ảnh đề thi, HTML, DXF/STEP, C).`;
  }
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) return "Tệp rỗng (0 byte).";
  if (sizeBytes > MAX_ANYTHING_UPLOAD_BYTES) {
    return `Vượt giới hạn ${MAX_ANYTHING_UPLOAD_BYTES / (1024 * 1024)} MB của Anything.`;
  }
  return null;
}

function isAllowedUploadUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === "https:") return true;
    return (
      parsed.protocol === "http:" &&
      (parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost")
    );
  } catch {
    return false;
  }
}

function isRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === "object" && val !== null;
}

function parsePresignResult(val: unknown): PresignAnythingUploadResult | null {
  if (!isRecord(val)) return null;
  if (
    typeof val.upload_id !== "string" ||
    typeof val.object_key !== "string" ||
    typeof val.bucket !== "string" ||
    typeof val.upload_url !== "string" ||
    typeof val.kind !== "string"
  ) {
    return null;
  }
  const vis: CourseVisibility =
    val.visibility === "public" || val.visibility === "lms_only" ? val.visibility : "private";
  return {
    upload_id: val.upload_id,
    object_key: val.object_key,
    bucket: val.bucket,
    upload_url: val.upload_url,
    expires_in_secs: typeof val.expires_in_secs === "number" ? val.expires_in_secs : 900,
    max_bytes: typeof val.max_bytes === "number" ? val.max_bytes : MAX_ANYTHING_UPLOAD_BYTES,
    kind: val.kind,
    visibility: vis,
  };
}

function parseUploadResult(val: unknown): AnythingUploadResult | null {
  if (!isRecord(val)) return null;
  if (
    typeof val.id !== "string" ||
    typeof val.filename !== "string" ||
    typeof val.size_bytes !== "number" ||
    typeof val.kind !== "string" ||
    typeof val.status !== "string"
  ) {
    return null;
  }
  const vis: CourseVisibility =
    val.visibility === "public" || val.visibility === "lms_only" ? val.visibility : "private";
  return {
    id: val.id,
    filename: val.filename,
    size_bytes: val.size_bytes,
    kind: val.kind,
    visibility: vis,
    public_bundle_allowed: val.public_bundle_allowed === true,
    status: val.status,
  };
}

export type AnythingFetcher = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Response>;

export async function uploadAnythingFile(options: {
  apiBase: string;
  file: Blob & { name: string; type?: string };
  subjectCode?: UploadSubjectCode;
  visibility: CourseVisibility;
  copyrightPolicy: CopyrightPolicy;
  authToken?: string;
  fetcher?: AnythingFetcher;
  onStage?: (stage: string) => void;
}): Promise<AnythingUploadResult> {
  const errMsg = validateClientUploadFile(options.file.name, options.file.size);
  if (errMsg) throw new Error(errMsg);

  const fetcher = options.fetcher ?? fetch;
  const base = options.apiBase.replace(/(?<!\/)\/+$/, "");
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (options.authToken) {
    headers.Authorization = `Bearer ${options.authToken}`;
  }

  options.onStage?.("Xin URL tải lên S3 (không giới hạn 10 MB)…");
  const body: PresignAnythingUploadPayload = {
    filename: options.file.name,
    content_type: options.file.type || undefined,
    size_bytes: options.file.size,
    subject_code: options.subjectCode,
    visibility: options.visibility,
    copyright_policy: {
      owner_label: options.copyrightPolicy.ownerLabel,
      source_origin: options.copyrightPolicy.sourceOrigin,
      redistributable: options.copyrightPolicy.redistributable,
      takedown_requested: options.copyrightPolicy.takedownRequested,
    },
  };

  const presignResp = await fetcher(`${base}/v1/anything/uploads/presign`, {
    method: "POST",
    headers,
    credentials: "include",
    body: JSON.stringify(body),
  });
  if (!presignResp.ok) {
    throw new Error(`Presign thất bại (${presignResp.status})`);
  }
  const presign = parsePresignResult(await presignResp.json());
  if (!presign || !isAllowedUploadUrl(presign.upload_url)) {
    throw new Error("Phản hồi presign không hợp lệ");
  }
  if (options.file.size > presign.max_bytes) {
    throw new Error(`Vượt giới hạn ${presign.max_bytes} byte từ presign.`);
  }

  options.onStage?.("Đang tải thẳng lên S3…");
  const putResp = await fetcher(presign.upload_url, {
    method: "PUT",
    headers: options.file.type ? { "Content-Type": options.file.type } : undefined,
    body: options.file,
  });
  if (!putResp.ok) {
    throw new Error(`Tải S3 thất bại (${putResp.status})`);
  }

  options.onStage?.("Xác nhận kích thước & quy tắc bản quyền…");
  const finalizeResp = await fetcher(`${base}/v1/anything/uploads/finalize`, {
    method: "POST",
    headers,
    credentials: "include",
    body: JSON.stringify({
      upload_id: presign.upload_id,
      object_key: presign.object_key,
      filename: options.file.name,
      content_type: options.file.type || undefined,
      size_bytes: options.file.size,
      subject_code: options.subjectCode,
      visibility: options.visibility,
      copyright_policy: body.copyright_policy,
    }),
  });
  if (!finalizeResp.ok) {
    throw new Error(`Finalize thất bại (${finalizeResp.status})`);
  }
  const finalized = parseUploadResult(await finalizeResp.json());
  if (!finalized) {
    throw new Error("Phản hồi finalize không hợp lệ");
  }
  return finalized;
}
