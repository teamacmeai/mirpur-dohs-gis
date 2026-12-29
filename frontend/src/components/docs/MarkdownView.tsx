"use client";

import { useState, type ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeSlug from "rehype-slug";
import rehypeHighlight from "rehype-highlight";

function extractText(node: ReactNode): string {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(extractText).join("");
  if (typeof node === "object" && "props" in node) {
    const el = node as { props?: { children?: ReactNode } };
    return extractText(el.props?.children);
  }
  return "";
}

function CopyablePre({ children }: { children?: ReactNode }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    const text = extractText(children);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="group relative my-4">
      <button
        type="button"
        onClick={handleCopy}
        aria-label="Copy code block"
        className="absolute right-2 top-2 min-h-[36px] rounded-lg border border-border bg-surface px-3 text-xs font-semibold text-ink shadow-sm hover:bg-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary print:hidden"
      >
        {copied ? "Copied" : "Copy"}
      </button>
      <pre className="overflow-x-auto rounded-card border border-border bg-slate-900 p-4 pr-20 text-sm text-slate-100">
        {children}
      </pre>
    </div>
  );
}

export function MarkdownView({ content }: { content: string }) {
  // No rehype-raw: raw HTML in Markdown is never rendered as DOM elements.
  return (
    <article className="docs-prose min-w-0 max-w-none space-y-4 break-words text-base leading-relaxed text-ink">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeSlug, rehypeHighlight]}
        components={{
          h1: ({ children, id }) => (
            <h1 id={id} className="mt-2 scroll-mt-20 border-b border-border pb-3 text-3xl font-bold text-ink">
              {children}
            </h1>
          ),
          h2: ({ children, id }) => (
            <h2 id={id} className="mt-8 scroll-mt-20 border-b border-border pb-2 text-2xl font-bold text-ink">
              {children}
            </h2>
          ),
          h3: ({ children, id }) => (
            <h3 id={id} className="mt-6 scroll-mt-20 text-xl font-semibold text-ink">
              {children}
            </h3>
          ),
          p: ({ children }) => <p className="text-base leading-7 text-ink">{children}</p>,
          ul: ({ children }) => <ul className="list-disc space-y-1 pl-6">{children}</ul>,
          ol: ({ children }) => <ol className="list-decimal space-y-1 pl-6">{children}</ol>,
          a: ({ href, children }) => (
            <a
              href={href}
              className="font-medium text-primary underline underline-offset-2 hover:opacity-80"
            >
              {children}
            </a>
          ),
          blockquote: ({ children }) => (
            <blockquote className="border-l-4 border-primary bg-bg px-4 py-2 text-ink-muted">
              {children}
            </blockquote>
          ),
          code: ({ className, children, ...props }) => {
            const isBlock = typeof className === "string" && className.includes("language-");
            if (isBlock) {
              return (
                <code className={className} {...props}>
                  {children}
                </code>
              );
            }
            return (
              <code
                className="break-all rounded bg-bg px-1.5 py-0.5 font-mono text-sm text-ink"
                {...props}
              >
                {children}
              </code>
            );
          },
          pre: ({ children }) => <CopyablePre>{children}</CopyablePre>,
          table: ({ children }) => (
            <div className="my-4 overflow-x-auto rounded-card border border-border">
              <table className="w-full border-collapse text-left text-sm">{children}</table>
            </div>
          ),
          th: ({ children }) => (
            <th className="border-b border-border bg-bg px-3 py-2 font-semibold text-ink">
              {children}
            </th>
          ),
          td: ({ children }) => (
            <td className="border-b border-border px-3 py-2 align-top text-ink">{children}</td>
          ),
        }}
      >
        {content}
      </ReactMarkdown>
    </article>
  );
}
