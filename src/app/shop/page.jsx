import ShopGrid from "@/components/ShopGrid";
import { getAllShopItems } from "@/lib/catalog";

const SHOP_DESCRIPTION =
  "limited-run rock climbing and bouldering graphic tees designed by ppl climbing and guest artists. free us shipping.";

export const metadata = {
  title: "shop — climbing graphic tees",
  description: SHOP_DESCRIPTION,
  alternates: {
    canonical: "/shop",
  },
  openGraph: {
    type: "website",
    url: "/shop",
    title: "shop — ppl climbing",
    description: SHOP_DESCRIPTION,
  },
  twitter: {
    card: "summary_large_image",
    title: "shop — ppl climbing",
    description: SHOP_DESCRIPTION,
  },
};

export default async function ShopPage() {
  const items = await getAllShopItems();
  return (
    <>
      <h1
        style={{
          position: "absolute",
          width: 1,
          height: 1,
          padding: 0,
          margin: -1,
          overflow: "hidden",
          clip: "rect(0, 0, 0, 0)",
          whiteSpace: "nowrap",
          border: 0,
        }}
      >
        ppl climbing shop — rock climbing and bouldering graphic tees
      </h1>
      <ShopGrid catalogItems={items} />
    </>
  );
}
