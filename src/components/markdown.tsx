import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { cn } from "@/lib/utils";

// Styles for model-written Markdown (no typography plugin in this project). Links open in a new tab.
const components: Components = {
  p: ({ node: _node, ...props }) => <p className="leading-relaxed" {...props} />,
  strong: ({ node: _node, ...props }) => <strong className="font-semibold text-foreground" {...props} />,
  ul: ({ node: _node, ...props }) => <ul className="list-disc space-y-1 pl-5" {...props} />,
  ol: ({ node: _node, ...props }) => <ol className="list-decimal space-y-1 pl-5" {...props} />,
  h1: ({ node: _node, ...props }) => <h3 className="font-semibold text-foreground" {...props} />,
  h2: ({ node: _node, ...props }) => <h3 className="font-semibold text-foreground" {...props} />,
  h3: ({ node: _node, ...props }) => <h3 className="mt-1 font-semibold text-foreground" {...props} />,
  a: ({ node: _node, ...props }) => (
    <a className="underline underline-offset-2" target="_blank" rel="noreferrer" {...props} />
  ),
  code: ({ node: _node, ...props }) => <code className="rounded bg-muted px-1 py-0.5 text-[0.85em]" {...props} />,
  table: ({ node: _node, ...props }) => (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm" {...props} />
    </div>
  ),
  th: ({ node: _node, ...props }) => <th className="border-b px-2 py-1 font-medium" {...props} />,
  td: ({ node: _node, ...props }) => <td className="border-b px-2 py-1" {...props} />,
};

// Models often write a section title as a bold line followed by a single newline, which Markdown
// would merge into the paragraph below; treat such lines as headings.
const boldLineHeadings = (text: string) => text.replace(/^\s*\*\*([^*\n]+?)\*\*:?\s*$/gm, "### $1");

export function Markdown({ children, className }: { children: string; className?: string }) {
  return (
    <div className={cn("flex flex-col gap-2 text-sm text-muted-foreground", className)}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {boldLineHeadings(children)}
      </ReactMarkdown>
    </div>
  );
}
