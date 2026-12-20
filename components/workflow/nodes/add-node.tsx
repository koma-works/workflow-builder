"use client";

import type { NodeProps } from "@xyflow/react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useSession } from "@/lib/auth-client";
import { useEffect, useMemo } from "react";
import { useIsAuthenticated } from "@/components/auth/provider";
import { AuthDialog } from "@/components/auth/dialog";

type AddNodeData = {
  onClick?: () => void;
};

export function AddNode({ data }: NodeProps & { data?: AddNodeData }) {
  const isLoggedIn = useIsAuthenticated();

  useEffect(() => {    
  }, [isLoggedIn]);

  return (
    <div className="flex flex-col items-center justify-center gap-8 rounded-lg border border-border border-dashed bg-background/50 p-8 backdrop-blur-sm">
      <div className="text-center">
        <h1 className="mb-2 font-bold text-3xl">
          Workflow builder
        </h1>
       
      </div>
      {isLoggedIn ? (
      <Button disabled={!isLoggedIn} className="gap-2 shadow-lg" onClick={data.onClick} size="default">
        <Plus className="size-4" />
        Add a Step
      </Button>
      ) : (
         <AuthDialog>
        <Button className="gap-2 shadow-lg" size="default">
          Sign In
        </Button>
        </AuthDialog>
      )}
    </div>
  );
}
