import { notFound, redirect } from "next/navigation";
import { flattenNav, isDocsEnabled, readDocNav } from "@/lib/docs";

export const dynamic = "force-dynamic";

export default function DocsIndexPage() {
  if (!isDocsEnabled()) {
    notFound();
  }
  const nav = readDocNav();
  const flat = flattenNav(nav);
  if (flat.length === 0) {
    notFound();
  }
  redirect(`/docs/${flat[0].item.slug}`);
}
