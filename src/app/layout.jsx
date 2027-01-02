import { Michroma } from "next/font/google";
import localFont from "next/font/local";
import { CartProvider } from "@/components/shop/CartProvider";
import GlobalCrtOverlay from "@/components/effects/GlobalCrtOverlay";
import { PageTransitionProvider } from "@/components/layout/PageTransition";
import "./globals.css";

const michroma = Michroma({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-michroma",
  display: "swap",
  preload: false,
});

const emotionEngine = localFont({
  src: "./emotion-engine.ttf",
  variable: "--font-emotion-engine",
  display: "swap",
  preload: false,
});

const SITE_URL = "https://pplclimb.ing";
const DEFAULT_DESCRIPTION =
  "indie rock climbing and bouldering graphic tees, climbing videos, and art by ppl climbing.";
const DEFAULT_OG_IMAGE = "/shirts/printful/template-112237101-back.png";

export const metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "ppl",
    template: "ppl - %s",
  },
  description: DEFAULT_DESCRIPTION,
  referrer: "strict-origin-when-cross-origin",
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    siteName: "ppl climbing",
    url: SITE_URL,
    title: "ppl",
    description: DEFAULT_DESCRIPTION,
    images: [
      {
        url: DEFAULT_OG_IMAGE,
        width: 1000,
        height: 1000,
        alt: "ppl climbing graphic tee artwork",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "ppl",
    description: DEFAULT_DESCRIPTION,
    images: [DEFAULT_OG_IMAGE],
  },
};

const SITE_JSON_LD = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      name: "ppl climbing",
      url: SITE_URL,
    },
    {
      "@type": "WebSite",
      name: "ppl climbing",
      url: SITE_URL,
    },
  ],
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body
        className={`${michroma.className} ${michroma.variable} ${emotionEngine.variable}`}
      >
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(SITE_JSON_LD).replace(/</g, "\\u003c"),
          }}
        />
        <PageTransitionProvider>
          <CartProvider>{children}</CartProvider>
        </PageTransitionProvider>
        <GlobalCrtOverlay />
      </body>
    </html>
  );
}
