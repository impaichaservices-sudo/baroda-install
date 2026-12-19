/** Export statique : le panneau est un ensemble de fichiers servis par Nginx, sans serveur Node. */
const nextConfig = {
  output: 'export',
  images: { unoptimized: true },
  trailingSlash: true,
  poweredByHeader: false,
};
export default nextConfig;
