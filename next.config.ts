import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // Avoid corrupted Turbopack .sst panics when the dev server is stopped abruptly.
    turbopackFileSystemCacheForDev: false,
  },
};

export default nextConfig;
