/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // TypeScript errors now fail the build (type-check is clean as of the
  // security+types hardening pass). ESLint stays off during builds for now —
  // re-enable once the lint backlog is cleared.
  typescript: {
    ignoreBuildErrors: false,
  },
  eslint: {
    ignoreDuringBuilds: true,
  },
  // Disable next/image optimization so local PNGs (Edme logo) work without remote-domain config.
  images: {
    unoptimized: true,
  },
  experimental: { typedRoutes: false },
};

module.exports = nextConfig;
