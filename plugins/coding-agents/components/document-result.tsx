"use client";

import { Copy, Download } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { ResultComponentProps } from "@/plugins/registry";

type DocumentData = { document: string; repository?: string };

function isDocumentData(output: unknown): output is DocumentData {
  return (
    typeof output === "object" &&
    output !== null &&
    "document" in output &&
    typeof output.document === "string"
  );
}

/** Shows a generated Markdown document, with buttons to copy or download it */
export function DocumentResult({ output }: ResultComponentProps) {
  if (!isDocumentData(output)) {
    // A failed run has no document, only a message
    return (
      <p className="text-muted-foreground text-xs">No document was written.</p>
    );
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(output.document);
      toast.success("Document copied");
    } catch {
      toast.error("Could not copy the document");
    }
  };

  const download = () => {
    const url = URL.createObjectURL(
      new Blob([output.document], { type: "text/markdown" })
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = `${output.repository?.split("/").pop() || "repository"}-overview.md`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-2">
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
      <pre className="max-h-96 overflow-auto whitespace-pre-wrap break-words font-mono text-xs leading-relaxed">
        {output.document}
      </pre>
    </div>
  );
}
