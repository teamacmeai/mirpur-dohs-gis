import fs from "node:fs";
import path from "node:path";

export interface DocNavItem {
  slug: string;
  title: string;
  file: string;
}

export interface DocNavSection {
  title: string;
  items: DocNavItem[];
}

export interface DocNav {
  sections: DocNavSection[];
}

export interface DocHeading {
  depth: number;
  text: string;
  id: string;
}

export interface DocSearchEntry {
  slug: string;
  title: string;
  section: string;
  headings: string[];
}

export interface DocPage {
  item: DocNavItem;
  sectionTitle: string;
  content: string;
  headings: DocHeading[];
  prev: DocNavItem | null;
  next: DocNavItem | null;
}

const ALLOWED_ROOTS = ["docs/", "contracts/", "README.md"] as const;

export function isDocsEnabled(): boolean {
  return process.env.DOCS_ENABLED !== "false";
}

export function getRepoRoot(): string {
  const configured = process.env.DOCS_ROOT;
  if (configured && configured.trim().length > 0) {
    return path.resolve(configured.trim());
  }
  const cwd = process.cwd();
  if (fs.existsSync(path.join(cwd, "docs", "_nav.json"))) {
    return cwd;
  }
  return path.resolve(cwd, "..");
}

function isAllowedRelativePath(relPath: string): boolean {
  if (!relPath || relPath.includes("\\") || relPath.startsWith("/") || relPath.includes("..")) {
    return false;
  }
  return ALLOWED_ROOTS.some((prefix) => relPath === prefix || relPath.startsWith(prefix));
}

export function slugifyHeading(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[`*_~]/g, "")
    .replace(/[^\w\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-");
}

export function extractHeadings(markdown: string): DocHeading[] {
  const headings: DocHeading[] = [];
  const lines = markdown.split(/\r?\n/);
  let inFence = false;
  const seen = new Map<string, number>();

  for (const line of lines) {
    if (/^\s*(```|~~~)/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const match = /^(#{2,3})\s+(.+?)\s*$/.exec(line);
    if (!match) continue;
    const depth = match[1].length;
    const rawText = match[2].replace(/\s+#+\s*$/, "").trim();
    const base = slugifyHeading(rawText);
    if (!base) continue;
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    const id = count === 0 ? base : `${base}-${count}`;
    headings.push({ depth, text: rawText, id });
  }
  return headings;
}

export function readDocNav(repoRoot: string = getRepoRoot()): DocNav {
  const navPath = path.join(repoRoot, "docs", "_nav.json");
  const raw = fs.readFileSync(navPath, "utf-8");
  const parsed = JSON.parse(raw) as DocNav;
  return {
    sections: Array.isArray(parsed.sections) ? parsed.sections : [],
  };
}

export function flattenNav(nav: DocNav): { item: DocNavItem; sectionTitle: string }[] {
  const out: { item: DocNavItem; sectionTitle: string }[] = [];
  for (const section of nav.sections) {
    for (const item of section.items) {
      out.push({ item, sectionTitle: section.title });
    }
  }
  return out;
}

export function readDocPage(slug: string, repoRoot: string = getRepoRoot()): DocPage | null {
  const nav = readDocNav(repoRoot);
  const flat = flattenNav(nav);
  const index = flat.findIndex((entry) => entry.item.slug === slug);
  if (index === -1) return null;

  const { item, sectionTitle } = flat[index];
  if (!isAllowedRelativePath(item.file)) {
    return null;
  }

  const resolved = path.resolve(repoRoot, item.file);
  const rootWithSep = repoRoot.endsWith(path.sep) ? repoRoot : repoRoot + path.sep;
  if (resolved !== repoRoot && !resolved.startsWith(rootWithSep)) {
    return null;
  }
  if (!fs.existsSync(resolved)) {
    return null;
  }

  const content = fs.readFileSync(resolved, "utf-8");
  return {
    item,
    sectionTitle,
    content,
    headings: extractHeadings(content),
    prev: index > 0 ? flat[index - 1].item : null,
    next: index < flat.length - 1 ? flat[index + 1].item : null,
  };
}

export function buildSearchIndex(repoRoot: string = getRepoRoot()): DocSearchEntry[] {
  const nav = readDocNav(repoRoot);
  const entries: DocSearchEntry[] = [];
  for (const section of nav.sections) {
    for (const item of section.items) {
      if (!isAllowedRelativePath(item.file)) continue;
      const fullPath = path.resolve(repoRoot, item.file);
      let headings: string[] = [];
      if (fs.existsSync(/*turbopackIgnore: true*/ fullPath)) {
        const md = fs.readFileSync(/*turbopackIgnore: true*/ fullPath, "utf-8");
        headings = extractHeadings(md).map((h) => h.text);
      }
      entries.push({
        slug: item.slug,
        title: item.title,
        section: section.title,
        headings,
      });
    }
  }
  return entries;
}
