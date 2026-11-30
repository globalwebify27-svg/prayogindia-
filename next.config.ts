import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false,
  images: {
    unoptimized: true,
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
      },
      {
        protocol: 'https',
        hostname: 'res.cloudinary.com',
      },
    ],
  },
  experimental: {
    optimizePackageImports: ['lucide-react', 'framer-motion'],
  },
  async redirects() {
    return [
      {
        source: '/wishlist',
        destination: '/account/wishlist',
        permanent: true,
      },
    ];
  },
  async rewrites() {
    return [
      {
        source: '/terms-of-service',
        destination: '/terms',
      },
      {
        source: '/privacy-policy',
        destination: '/privacy',
      },
    ];
  },
};

export default nextConfig;
