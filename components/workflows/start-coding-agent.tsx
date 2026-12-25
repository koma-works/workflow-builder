import { BotIcon, ChevronRight } from "lucide-react";
import { Button } from "../ui/button";
import { AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "../ui/alert-dialog";

export function StartCodingAgentButton() {
  return (
    <AlertDialog>
        <AlertDialogTrigger asChild>
    <Button variant="default" size="sm" className="flex items-center gap-2">
      <BotIcon className="size-4" />
      Coding agent
      <ChevronRight className="size-4" />
    </Button>
    </AlertDialogTrigger>
    <AlertDialogContent>
      <AlertDialogHeader>
        <AlertDialogTitle>Start Coding Agent</AlertDialogTitle>
      </AlertDialogHeader>
      <AlertDialogDescription>
        The coding agent is a tool that can help you code your workflows.
      </AlertDialogDescription>
      <AlertDialogFooter>
        <Button variant="default" size="sm">
          Start
        </Button>
      </AlertDialogFooter>
    </AlertDialogContent>
    </AlertDialog>
  );
}