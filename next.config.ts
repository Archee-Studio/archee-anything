import type { NextConfig } from "next";

const apiBase = process.env.NEXT_PUBLIC_API_BASE ?? process.env.VITE_API_BASE ?? "";
const beaconToken =
  process.env.NEXT_PUBLIC_CF_BEACON_TOKEN ?? process.env.VITE_CF_BEACON_TOKEN ?? "";

const nextConfig: NextConfig = {
  output: "export",
  distDir: "dist",
  trailingSlash: true,
  reactStrictMode: true,
  images: {
    unoptimized: true,
  },
  env: {
    NEXT_PUBLIC_API_BASE: apiBase,
    NEXT_PUBLIC_CF_BEACON_TOKEN: beaconToken,
  },
};

export default nextConfig;
