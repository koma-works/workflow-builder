"use client";

import type { NodeProps } from "@xyflow/react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useSession } from "@/lib/auth-client";
import { useEffect, useMemo } from "react";
import { useIsAuthenticated, useActiveGroup } from "@/components/auth/provider";
import { AuthDialog } from "@/components/auth/dialog";
import Image from "next/image";
type AddNodeData = {
  onClick?: () => void;
};

export function AddNode({ data }: NodeProps & { data?: AddNodeData }) {
  const isLoggedIn = useIsAuthenticated();
  const activeGroup = useActiveGroup();
  useEffect(() => {    
  }, [isLoggedIn, activeGroup]);
    if (!isLoggedIn) {
    return null;
  }

  if (!activeGroup) {
    return null;
  }

  return (
    <div className="flex flex-col items-center justify-center gap-8 rounded-lg border border-2  border-dashed border-muted-foreground px-20 py-6 backdrop-blur-sm">
      <div className="text-center flex items-center gap-2 flex-col">
           {activeGroup.logoUrl ? <img className="w-16 h-16 rounded-full" src={activeGroup.logoUrl} alt={activeGroup.name} /> : activeGroup.name} 
        <h1 className="mb-2 font-bold text-3xl">
          Build your Workflow
        </h1>
        <p className="text-sm text-muted-foreground">
          will be visible for {activeGroup.name} users
        </p>
       
      </div>
      {isLoggedIn ? (
      <Button disabled={!isLoggedIn} className="gap-2 shadow-lg" onClick={data.onClick} size="default">
        <Plus className="size-4" />
        Get Started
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
