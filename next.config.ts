import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false,
  compress: true,
  images: {
    formats: ['image/avif', 'image/webp'],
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
  async headers() {
    return [
      {
        source: '/images/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
    ];
  },
  async redirects() {
    return [
      {
        source: '/wishlist',
        destination: '/account/wishlist',
        permanent: true,
      },
      {
        source: '/storemanager',
        destination: '/ranchi/storemanager',
        permanent: true,
      },
      {
        source: '/storemanager/:branch',
        destination: '/:branch/storemanager',
        permanent: true,
      },
      {
        source: '/terms',
        destination: '/about#terms',
        permanent: true,
      },
      {
        source: '/terms-of-service',
        destination: '/about#terms',
        permanent: true,
      },
      {
        source: '/privacy',
        destination: '/about#privacy',
        permanent: true,
      },
      {
        source: '/privacy-policy',
        destination: '/about#privacy',
        permanent: true,
      },
      {
        source: '/shipping',
        destination: '/about#shipping',
        permanent: true,
      },
      {
        source: '/returns',
        destination: '/about#returns',
        permanent: true,
      },
      {
        source: '/warranty',
        destination: '/about#warranty',
        permanent: true,
      },
      {
        source: '/disclaimer',
        destination: '/about#disclaimer',
        permanent: true,
      },
      {
        source: '/cookies',
        destination: '/about#cookies',
        permanent: true,
      },
      {
        source: '/checkout-flow-preview',
        destination: '/checkout',
        permanent: false,
      },
    ];
  },
};

export default nextConfig;
