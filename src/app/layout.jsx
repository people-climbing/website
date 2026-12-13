import localFont from "next/font/local";
import { CartProvider } from "@/components/CartProvider";
import "./globals.css";

const myFont = localFont({
  src: "./minima.ttf",
});

const emotionEngine = localFont({
  src: "./emotion-engine.ttf",
  variable: "--font-emotion-engine",
});

export const metadata = {
  title: "ppl",
  description: "ppl climbing",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body className={`${myFont.className} ${emotionEngine.variable}`}>
        <CartProvider>{children}</CartProvider>
      </body>
    </html>
  );
}
