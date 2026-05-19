import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@alphatv/core", "@alphatv/db", "@alphatv/auth"],
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "**",
      },
    ],
  },
};

export default nextConfig;
