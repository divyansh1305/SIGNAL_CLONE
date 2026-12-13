import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Pin the project root so a stray lockfile in a parent folder can't confuse Next.js.
  outputFileTracingRoot: path.join(__dirname),
};

export default nextConfig;
