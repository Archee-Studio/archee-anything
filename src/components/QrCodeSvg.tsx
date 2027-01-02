import { useMemo } from "react";

import { encodeQrMatrix } from "@/lib/qr";

export function QrCodeSvg({ value, pixelSize = 160 }: { value: string; pixelSize?: number }) {
  const { total, cells } = useMemo(() => {
    const { size, modules } = encodeQrMatrix(value);
    const quiet = 2;
    const out: Array<{ x: number; y: number }> = [];
    for (let r = 0; r < size; r += 1) {
      const row = modules[r];
      if (!row) continue;
      for (let c = 0; c < size; c += 1) {
        if (row[c]) {
          out.push({ x: c + quiet, y: r + quiet });
        }
      }
    }
    return { total: size + quiet * 2, cells: out };
  }, [value]);

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${total} ${total}`}
      width={pixelSize}
      height={pixelSize}
      role="img"
      aria-label={`QR code for ${value}`}
    >
      <rect width={total} height={total} fill="#ffffff" />
      <g fill="#131b26">
        {cells.map((cell) => (
          <rect key={`${cell.x}-${cell.y}`} x={cell.x} y={cell.y} width={1} height={1} />
        ))}
      </g>
    </svg>
  );
}
