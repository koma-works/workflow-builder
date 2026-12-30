"use client";

import { Copy, Download } from "lucide-react";
import { toast } from "sonner";
import { Markdown } from "@/components/markdown";
import { Button } from "@/components/ui/button";
import type { ResultComponentProps } from "@/plugins/registry";

type DocumentData = {
  document: string;
  version?: string;
  period?: string;
  leftOut: { title: string; url: string }[];
  warnings: string[];
};

const FILE_NAME_SYMBOLS = /[^\w.-]+/g;

function isDocumentData(output: unknown): output is DocumentData {
  return (
    typeof output === "object" &&
    output !== null &&
    "document" in output &&
    "leftOut" in output &&
    "warnings" in output
  );
}

/** The document, and what is not in it */
function DocumentResult({
  output,
  name,
}: ResultComponentProps & { name: "changelog" | "report" }) {
  if (!isDocumentData(output)) {
    // A failed run has no document, only a message
    return (
      <p className="text-muted-foreground text-xs">No {name} was written.</p>
    );
  }
  const { document: markdown, version, period, leftOut, warnings } = output;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(markdown);
      toast.success(`The ${name} was copied`);
    } catch {
      toast.error(`Could not copy the ${name}`);
    }
  };

  const download = () => {
    const url = URL.createObjectURL(
      new Blob([markdown], { type: "text/markdown" })
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = `${[name, version || period].filter(Boolean).join("-").replace(FILE_NAME_SYMBOLS, "-")}.md`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-3">
      {warnings.length > 0 && (
        <div className="rounded-lg border border-warning/50 px-3 py-2 text-xs">
          <p className="font-medium">Some changes may be missing</p>
          <ul className="mt-1 list-disc pl-4">
            {[...new Set(warnings)].map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </div>
      )}
      <div className="flex justify-end gap-1">
        <Button onClick={copy} size="sm" type="button" variant="ghost">
          <Copy />
          Copy
        </Button>
        <Button onClick={download} size="sm" type="button" variant="ghost">
          <Download />
          Download .md
        </Button>
      </div>
      <div className="max-h-96 overflow-auto">
        <Markdown>{markdown}</Markdown>
      </div>
      {leftOut.length > 0 && (
        <details className="text-xs">
          <summary className="cursor-pointer text-muted-foreground">
            {leftOut.length} left out
          </summary>
          <ul className="mt-2 max-h-60 list-disc space-y-1 overflow-auto pl-4">
            {leftOut.map(({ title, url }) => (
              <li key={`${url}${title}`}>
                {url.startsWith("https://") ? (
                  <a
                    className="text-link hover:underline"
                    href={url}
                    rel="noopener"
                    target="_blank"
                  >
                    {title}
                  </a>
                ) : (
                  title
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

export function ChangelogResult(props: ResultComponentProps) {
  return <DocumentResult {...props} name="changelog" />;
}

export function CommitReportResult(props: ResultComponentProps) {
  return <DocumentResult {...props} name="report" />;
}
