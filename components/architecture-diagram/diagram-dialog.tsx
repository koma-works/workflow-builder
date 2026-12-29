"use client";

import { Maximize2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { ArchitectureDiagram } from "./architecture-diagram";
import type { ArchitectureDiagramData } from "./types";

/** A button that opens a diagram over the page */
export function DiagramDialog({
  label,
  diagram,
}: {
  label: string;
  diagram: ArchitectureDiagramData;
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
        <ArchitectureDiagram
          diagram={diagram}
          onClose={() => setIsOpen(false)}
        />
      </DialogContent>
    </Dialog>
  );
}
