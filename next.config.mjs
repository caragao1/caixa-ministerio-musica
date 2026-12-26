/** @type {import('next').NextConfig} */
const nextConfig = {
  async rewrites() {
    // A EFÍ chama <URL cadastrada>/pix
    return [{ source: "/api/webhook/pix", destination: "/api/webhook" }];
  },
};
export default nextConfig;
