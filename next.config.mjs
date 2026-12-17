/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    // Product images are served from the WordPress uploads folder (with or without www).
    remotePatterns: ['aliandabi.com', 'www.aliandabi.com'].map((hostname) => ({
      protocol: 'https',
      hostname,
      pathname: '/wp-content/uploads/**',
    })),
  },
  // The WordPress wishlist page (YITH) lived at /wishlist-2/; send old links to the new page.
  async redirects() {
    return [{ source: '/wishlist-2', destination: '/wishlist', permanent: false }];
  },
};

export default nextConfig;
