import type { Metadata, Viewport } from "next";
import { Roboto } from "next/font/google";
import "./globals.css";
import { StoreProvider } from "@/context/StoreContext";
import { AppShell } from "@/components/AppShell";

const roboto = Roboto({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-roboto",
  display: "swap",
});

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") || "https://prayogindia.com";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
};

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "Prayog India | Mechatronics, Robotics & STEM Hardware Store",
    template: "%s | Prayog India",
  },
  description:
    "Official online store for robotics kits, microcontrollers, Arduino, Raspberry Pi, drone components, STEM educational kits, and electronic sensors with Pan-India dispatch.",
  keywords: [
    "Robotics Kits",
    "Arduino Boards",
    "Raspberry Pi India",
    "STEM Hardware",
    "Drone Components",
    "Mechatronics India",
    "Electronic Sensors",
    "DIY Electronics",
    "Prayog India Store",
  ],
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    locale: "en_IN",
    url: siteUrl,
    siteName: "Prayog India",
    title: "Prayog India | Mechatronics, Robotics & STEM Hardware Store",
    description:
      "Official online store for robotics kits, microcontrollers, Arduino, Raspberry Pi, drone components, STEM educational kits, and electronic sensors with Pan-India dispatch.",
    images: [
      {
        url: "/images/prayog-logo.png",
        width: 1200,
        height: 630,
        alt: "Prayog India Robotics & STEM Hardware",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Prayog India | Mechatronics, Robotics & STEM Hardware Store",
    description:
      "Official online store for robotics kits, microcontrollers, Arduino, Raspberry Pi, drone components, STEM educational kits, and electronic sensors with Pan-India dispatch.",
    images: ["/images/prayog-logo.png"],
  },
  icons: {
    icon: "/images/prayog-logo.png",
    shortcut: "/images/prayog-logo.png",
    apple: "/images/prayog-logo.png",
  },
};

const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": `${siteUrl}/#organization`,
      name: "Prayog India",
      url: siteUrl,
      logo: `${siteUrl}/images/prayog-logo.png`,
      description: "Leading provider of mechatronics, STEM innovation, and robotics technology hardware in India.",
      contactPoint: {
        "@type": "ContactPoint",
        telephone: "+91-8709789641",
        contactType: "customer service",
        areaServed: "IN",
        availableLanguage: ["en", "hi"],
      },
      sameAs: [
        "https://www.facebook.com/prayogindia",
        "https://www.instagram.com/prayogindia",
        "https://www.linkedin.com/company/prayog-india",
      ],
    },
    {
      "@type": "WebSite",
      "@id": `${siteUrl}/#website`,
      url: siteUrl,
      name: "Prayog India",
      publisher: {
        "@id": `${siteUrl}/#organization`,
      },
      potentialAction: {
        "@type": "SearchAction",
        target: `${siteUrl}/search?q={search_term_string}`,
        "query-input": "required name=search_term_string",
      },
    },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${roboto.variable} antialiased overflow-x-clip w-full max-w-full`}
    >
      <head>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      </head>
      <body className="min-h-screen flex flex-col font-sans overflow-x-clip w-full max-w-full">
        <StoreProvider>
          <AppShell>{children}</AppShell>
        </StoreProvider>
      </body>
    </html>
  );
}
