import { initialsForHandle } from "@/lib/users";

const AVATAR_HUES = [220, 192, 162, 265, 28, 340] as const;

export function avatarHueForHandle(handle: string): number {
  let hash = 0;
  const normalized = handle.trim().toLowerCase();
  for (let i = 0; i < normalized.length; i += 1) {
    hash = (hash * 31 + normalized.charCodeAt(i)) >>> 0;
  }
  return AVATAR_HUES[hash % AVATAR_HUES.length] ?? 220;
}

export function OwnerAvatar({
  handle,
  size = "md",
}: {
  handle: string;
  size?: "sm" | "md" | "lg";
}) {
  const hue = avatarHueForHandle(handle);
  const sizeClass = size === "sm" ? " sm" : size === "lg" ? " lg" : "";

  return (
    <span
      className={`avatar-circle${sizeClass}`}
      style={{
        backgroundColor: `hsl(${hue} 48% 28%)`,
        borderColor: `hsl(${hue} 58% 58% / 0.45)`,
        color: `hsl(${hue} 85% 92%)`,
      }}
      aria-hidden="true"
    >
      {initialsForHandle(handle)}
    </span>
  );
}
