import { notFound } from "next/navigation";
import { shopItems, getShopItemBySlug } from "@/config/shop";
import ShopItem from "@/components/ShopItem";

export function generateStaticParams() {
  return shopItems.map((item) => ({
    slug: item.slug,
  }));
}

export default async function ShopItemPage({ params }) {
  const { slug } = await params;
  const item = getShopItemBySlug(slug);

  if (!item) {
    notFound();
  }

  return <ShopItem item={item} backHref="/shop" backLabel="← shop" />;
}
