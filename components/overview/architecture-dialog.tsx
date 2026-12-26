import { DiagramDialog } from "@/components/architecture-diagram/diagram-dialog";
import { softwareFactoryDiagram } from "@/components/architecture-diagram/software-factory";

export function ArchitectureDialog() {
  return (
    <DiagramDialog diagram={softwareFactoryDiagram} label="Architecture" />
  );
}
