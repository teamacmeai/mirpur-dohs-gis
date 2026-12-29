import { notFound } from "next/navigation";
import { DocsShell } from "@/components/docs/DocsShell";
import { MarkdownView } from "@/components/docs/MarkdownView";
import { buildSearchIndex, isDocsEnabled, readDocNav, readDocPage } from "@/lib/docs";

export const dynamic = "force-dynamic";

export default async function DocsSlugPage({
  params,
}: {
  params: Promise<{ slug: string[] }>;
}) {
  if (!isDocsEnabled()) {
    notFound();
  }

  const { slug } = await params;
  const key = slug.join("/");
  const page = readDocPage(key);
  if (!page) {
    notFound();
  }

  const nav = readDocNav();
  const searchIndex = buildSearchIndex();

  return (
    <DocsShell
      nav={nav}
      currentSlug={page.item.slug}
      headings={page.headings}
      prev={page.prev}
      next={page.next}
      searchIndex={searchIndex}
    >
      <p className="mb-2 text-xs font-bold uppercase tracking-wide text-ink-muted">
        {page.sectionTitle}
      </p>
      <MarkdownView content={page.content} />
    </DocsShell>
  );
}
