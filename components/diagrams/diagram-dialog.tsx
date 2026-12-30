"use client";

import { type DiagramData, DiagramViewer } from "@komaworks/diagram-editor";
import { Maximize2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

/** A button that opens a diagram over the page */
export function DiagramDialog({
  label,
  diagram,
}: {
  label: string;
  diagram: DiagramData;
}) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <Dialog onOpenChange={setIsOpen} open={isOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <Maximize2 />
          {label}
        </Button>
      </DialogTrigger>
      <DialogContent
        aria-describedby={undefined}
        className="border-0 bg-transparent p-0 shadow-none sm:max-w-[min(1440px,calc(100%-2rem))]"
        showCloseButton={false}
      >
        <DialogTitle className="sr-only">{diagram.title}</DialogTitle>
        <DiagramViewer
          className="max-h-[92vh] shadow-2xl"
          diagram={diagram}
          onClose={() => setIsOpen(false)}
        />
      </DialogContent>
    </Dialog>
  );
}
