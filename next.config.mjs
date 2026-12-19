/** @type {import('next').NextConfig} */
const nextConfig = {
  // FP Financing Hub reads PDFs page by page on the server with PDF.js, loaded
  // unbundled at run time (lib/fp-hub/extract.ts). Not serverExternalPackages:
  // that is site-wide and breaks HP-Hub's browser-side PDF.js build.
  outputFileTracingIncludes: {
    "/fp_financing_hub/**": ["./node_modules/@napi-rs/canvas/**", "./node_modules/@napi-rs/canvas-linux-x64-gnu/**", "./node_modules/pdfjs-dist/package.json", "./node_modules/pdfjs-dist/legacy/build/pdf.mjs", "./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs"],
    // Document covers: PDF first pages are drawn with PDF.js on a Node canvas.
    "/api/fp-hub/thumb/**": ["./node_modules/pdfjs-dist/package.json", "./node_modules/pdfjs-dist/legacy/build/pdf.mjs", "./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs", "./node_modules/@napi-rs/canvas/**", "./node_modules/@napi-rs/canvas-linux-x64-gnu/**"],
    // Report exports put the Astellic logo on the cover.
    "/api/fp-hub/report-export": ["./public/logo.png"],
  },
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
      // The FP Financing Hub portal moved under /portal when the public library took /fp_financing_hub.
      ...["login","documents","evidence","review","financing","analytics","roadmap","stakeholders","recommendations","reports","countries","admin","account","search","ask","discovery"].flatMap((sec) => [
        { source: `/fp_financing_hub/${sec}`, destination: `/fp_financing_hub/portal/${sec}`, permanent: false },
        { source: `/fp_financing_hub/${sec}/:path*`, destination: `/fp_financing_hub/portal/${sec}/:path*`, permanent: false },
      ]),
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
