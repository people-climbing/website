import { Michroma } from "next/font/google";
import localFont from "next/font/local";
import { CartProvider } from "@/components/CartProvider";
import { PageTransitionProvider } from "@/components/PageTransition";
import "./globals.css";

const michroma = Michroma({
  weight: "400",
  subsets: ["latin"],
  preload: false,
});

const emotionEngine = localFont({
  src: "./emotion-engine.ttf",
  variable: "--font-emotion-engine",
  preload: false,
});

export const metadata = {
  title: "ppl",
  description: "ppl climbing",
  referrer: "strict-origin-when-cross-origin",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body className={`${michroma.className} ${emotionEngine.variable}`}>
        <PageTransitionProvider>
          <CartProvider>{children}</CartProvider>
        </PageTransitionProvider>
      </body>
    </html>
  );
}
