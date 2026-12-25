"use client";

import { Network } from "lucide-react";
import { useState } from "react";
import { ArchitectureDiagram } from "@/components/architecture-diagram/architecture-diagram";
import { softwareFactoryDiagram } from "@/components/architecture-diagram/software-factory";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

/** A button that opens the architecture diagram over the page */
export function ArchitectureDialog() {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <Dialog onOpenChange={setIsOpen} open={isOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <Network />
          Architecture
        </Button>
      </DialogTrigger>
      <DialogContent
        aria-describedby={undefined}
        className="border-0 bg-transparent p-0 shadow-none sm:max-w-[min(1440px,calc(100%-2rem))]"
        showCloseButton={false}
      >
        <DialogTitle className="sr-only">
          {softwareFactoryDiagram.title}
        </DialogTitle>
        <ArchitectureDiagram
          defaultNodeId="linear"
          diagram={softwareFactoryDiagram}
          onClose={() => setIsOpen(false)}
        />
      </DialogContent>
    </Dialog>
  );
}
