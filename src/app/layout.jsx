import localFont from "next/font/local";
import { CartProvider } from "@/context/CartContext";
import CartDrawer from "@/components/CartDrawer";
import "./globals.css";

const myFont = localFont({
  src: "./minima.ttf",
});

export const metadata = {
  title: "ppl",
  description: "ppl climbing",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body className={myFont.className}>
        <CartProvider>
          {children}
          <CartDrawer />
        </CartProvider>
      </body>
    </html>
  );
}
