import { notFound } from "next/navigation";
import ShopItem from "@/components/ShopItem";
import { getAllShopItems, getCatalogItemContext } from "@/lib/catalog";

export async function generateStaticParams() {
  const items = await getAllShopItems();
  return items.map((item) => ({
    slug: item.slug,
  }));
}

export default async function ShopItemPage({ params }) {
  const { slug } = await params;
  const context = await getCatalogItemContext(slug);

  if (!context) {
    notFound();
  }

  return (
    <ShopItem
      key={context.item.slug}
      item={context.item}
      itemIndex={context.index}
      totalItems={context.totalItems}
      palette={context.palette}
      prevItem={context.prevItem}
      nextItem={context.nextItem}
    />
  );
}
