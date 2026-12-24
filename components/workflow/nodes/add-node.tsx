"use client";

import type { NodeProps } from "@xyflow/react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useEffect, useState } from "react";
import { useIsAuthenticated, useActiveGroup, useIsSessionPending } from "@/components/auth/provider";
import { AuthDialog } from "@/components/auth/dialog";
type AddNodeData = {
  onClick?: () => void;
};

export function AddNode({ data }: NodeProps & { data?: AddNodeData }) {
  const isLoggedIn = useIsAuthenticated();
  const isSessionPending = useIsSessionPending();
  const activeGroup = useActiveGroup();
  const [authDialogOpen, setAuthDialogOpen] = useState(!isLoggedIn && !isSessionPending);
  
  useEffect(() => {  

  }, [isLoggedIn, activeGroup]);
  
  useEffect(() => {
    console.log("authDialogOpen", authDialogOpen, isSessionPending);
  }, [authDialogOpen, isSessionPending]);
  useEffect(() => {
    if (!isLoggedIn && !isSessionPending) {
      setAuthDialogOpen(true);
    }
  }, [isLoggedIn, isSessionPending]);

  return (
    <div className="flex flex-col items-center justify-center gap-8 rounded-lg border border-2  border-dashed border-muted-foreground px-20 py-6 backdrop-blur-sm">
      <div className="text-center flex items-center gap-2 flex-col">
           {activeGroup?.logoUrl ? <img className="w-16 h-16 rounded-full" src={activeGroup.logoUrl} alt={activeGroup.name} /> : activeGroup?.name} 
        <h1 className="mb-2 font-bold text-3xl">
          {isLoggedIn ? `Build your Workflow` : `Sign in to build your Workflow`}
        </h1>
        <p hidden={!activeGroup} className="text-sm text-muted-foreground">
          will be visible for {activeGroup?.name} users
        </p>
       
      </div>
      {isLoggedIn ? (
      <Button disabled={!isLoggedIn} className="gap-2 shadow-lg" onClick={data.onClick} size="default">
        <Plus className="size-4" />
        Get Started
      </Button>
      ) : (
         <AuthDialog defaultOpen={authDialogOpen} >
        <Button className="gap-2 shadow-lg" size="default">
          Sign In
        </Button>
        </AuthDialog>
      )}
    </div>
  );
}
