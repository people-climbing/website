import ShopGrid from "@/components/ShopGrid";
import { getAllShopItems } from "@/lib/catalog";

export default async function ShopPage() {
  const items = await getAllShopItems();
  return <ShopGrid catalogItems={items} />;
}
