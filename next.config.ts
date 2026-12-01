import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["mongodb", "discord.js"],
  poweredByHeader: false,
};

export default nextConfig;
