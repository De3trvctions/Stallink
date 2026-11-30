import { redirect } from "next/navigation";

export default async function LegacyBoothRedirectPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  redirect(`/shop/${encodeURIComponent(slug)}`);
}
