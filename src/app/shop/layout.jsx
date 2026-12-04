import localFont from "next/font/local";

const emotionEngine = localFont({
  src: "../emotion-engine.ttf",
  variable: "--font-emotion-engine",
});

export default function ShopLayout({ children }) {
  return <div className={emotionEngine.variable}>{children}</div>;
}
