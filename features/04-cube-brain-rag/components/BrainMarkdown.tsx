"use client";

import Markdown, { type Components } from "react-markdown";

// Styling for the elements an answer actually uses, sized for the chat bubble.
// Uses the design tokens from app/globals.css.
const components: Components = {
  p: ({ children }) => <p className="[&:not(:first-child)]:mt-2">{children}</p>,
  ul: ({ children }) => <ul className="mt-2 list-disc space-y-1 pl-5">{children}</ul>,
  ol: ({ children }) => <ol className="mt-2 list-decimal space-y-1 pl-5">{children}</ol>,
  li: ({ children }) => <li className="pl-0.5 marker:text-[var(--muted)]">{children}</li>,
  strong: ({ children }) => <strong className="font-semibold text-[var(--bg-dark)]">{children}</strong>,
  em: ({ children }) => <em className="italic">{children}</em>,
  code: ({ children }) => (
    <code className="rounded bg-[var(--bg-dark)]/[0.06] px-1 py-0.5 font-mono text-[0.9em]">{children}</code>
  ),
  pre: ({ children }) => (
    <pre className="mt-2 overflow-x-auto rounded-lg bg-[var(--bg-dark)]/[0.06] p-3 text-[13px]">{children}</pre>
  ),
  h1: ({ children }) => <p className="mt-3 font-display font-bold first:mt-0">{children}</p>,
  h2: ({ children }) => <p className="mt-3 font-display font-bold first:mt-0">{children}</p>,
  h3: ({ children }) => <p className="mt-3 font-semibold first:mt-0">{children}</p>,
  a: ({ href, children }) => (
    <a href={href} target="_blank" rel="noopener noreferrer" className="underline decoration-[var(--gold)] underline-offset-2">
      {children}
    </a>
  ),
  blockquote: ({ children }) => (
    <blockquote className="mt-2 border-l-2 border-[var(--border)] pl-3 text-[var(--muted)]">{children}</blockquote>
  ),
};

/**
 * Renders an assistant answer as Markdown. Raw HTML is never rendered
 * (react-markdown escapes it unless a raw-HTML plugin is added, and none is),
 * and images are dropped so an answer can't load anything from elsewhere.
 */
export function BrainMarkdown({ children }: { children: string }) {
  return (
    <Markdown components={components} disallowedElements={["img"]} unwrapDisallowed>
      {children}
    </Markdown>
  );
}
