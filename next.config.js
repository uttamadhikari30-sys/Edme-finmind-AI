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
  // Pages that were merged into others or removed. Old links and bookmarks keep working.
  async redirects() {
    return [
      { source: "/budget-aop", destination: "/aop-builder", permanent: false },
      { source: "/aop-financials", destination: "/aop-pl", permanent: false },
      { source: "/balance-sheet", destination: "/aop-pl?statement=bs", permanent: false },
      { source: "/aop-bs", destination: "/aop-pl?statement=bs", permanent: false },
      { source: "/aop-cfs", destination: "/aop-pl?statement=cfs", permanent: false },
      { source: "/reconciliation", destination: "/reconciliation-fs", permanent: false },
      { source: "/auth/callback", destination: "/callback", permanent: false },
      { source: "/allocation-rules", destination: "/rule-engine/allocation", permanent: false },
      { source: "/adjustments", destination: "/rule-engine/adjustments", permanent: false },
      { source: "/aop-costs", destination: "/aop-approvals", permanent: false },
      { source: "/admin-expenses", destination: "/cost-control", permanent: false },
      ...["/journal-entries/:path*", "/debtors-payables", "/chart-of-accounts"].map((source) => ({ source, destination: "/ledger-upload", permanent: false })),
    ];
  },
};

module.exports = nextConfig;
