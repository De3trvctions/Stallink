import { Suspense } from "react";
import { HomeView } from "@/components/home-view";
import { getCatalog, type Good } from "@/lib/api";

async function HomeCatalogData() {
  let goods: Good[] = [];
  let unavailable = false;
  try {
    const result = await getCatalog();
    goods = result.goods;
  } catch {
    unavailable = true;
  }
  return <HomeView initialGoods={goods} initialUnavailable={unavailable} />;
}

export default function HomePage() {
  return (
    <Suspense fallback={<div className="empty-state" role="status"><span className="empty-state__mark" aria-hidden="true">✳</span><p>正在加载商品…</p></div>}>
      <HomeCatalogData />
    </Suspense>
  );
}
