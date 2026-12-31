import ShopGrid from "@/components/shop/ShopGrid";
import { getAllShopItems } from "@/lib/catalog";

const SHOP_DESCRIPTION =
  "limited-run rock climbing and bouldering graphic tees designed by ppl climbing and guest artists. free us shipping.";

export const metadata = {
  title: "shop",
  description: SHOP_DESCRIPTION,
  alternates: {
    canonical: "/shop",
  },
  openGraph: {
    type: "website",
    url: "/shop",
    title: "ppl - shop",
    description: SHOP_DESCRIPTION,
  },
  twitter: {
    card: "summary_large_image",
    title: "ppl - shop",
    description: SHOP_DESCRIPTION,
  },
};

export default async function ShopPage() {
  const items = (await getAllShopItems()).map((item) => ({
    slug: item.slug,
    title: item.title,
    price: item.price,
    images: (item.images || []).slice(0, 2),
    palette: item.palette,
  }));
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
