/** @type {import('next').NextConfig} */
const nextConfig = {
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          // No page on this site should ever be iframed (clickjacking protection)
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
        ],
      },
    ];
  },
  async rewrites() {
    return [
      // AstelPay is a separate Vercel project (C:\Projects\AstelPay), served
      // under /astelpay as an unlisted, link-only module.
      { source: "/astelpay", destination: "https://astelpay.vercel.app/astelpay" },
      { source: "/astelpay/:path*", destination: "https://astelpay.vercel.app/astelpay/:path*" },
    ];
  },
  async redirects() {
    return [
      // Contact moved under About; old links (and their ?subject=) keep working.
      { source: "/contact", destination: "/about/contact", permanent: true },
      // The Astelfin company room was removed — send old bookmarks/history
      // to the Astellic overview instead of a 404.
      {
        source: "/astelfin_26/astelfin",
        destination: "/astelfin_26/overview",
        permanent: false,
      },
      {
        source: "/astelfin_26/astelfin/:path*",
        destination: "/astelfin_26/overview",
        permanent: false,
      },
      {
        source: "/thematic-areas/:path*",
        destination: "/",
        permanent: true,
      },
      {
        source: "/health-policy-and-systems-strengthening",
        destination: "/",
        permanent: true,
      },
    ];
  },
};
export default nextConfig;
