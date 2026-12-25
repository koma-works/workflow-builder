import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";

/** Shown in place of data that is loading, or that couldn't be loaded */
export function LoadState({
  error,
  onRetry,
}: {
  error: string | null;
  onRetry: () => void;
}) {
  return (
    <div className="flex flex-col items-center gap-4 py-16 text-center">
      {error ? (
        <>
          <p role="alert">{error}</p>
          <Button onClick={onRetry} variant="outline">
            Try again
          </Button>
        </>
      ) : (
        <Spinner className="size-6" />
      )}
    </div>
  );
}

export function EmptyState({
  title,
  children,
}: {
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="rounded-lg border border-dashed px-6 py-16 text-center">
      <p className="font-medium">{title}</p>
      {children && (
        <div className="mt-1 text-muted-foreground text-sm">{children}</div>
      )}
    </div>
  );
}

/** Some of the data is missing, the rest is shown */
export function PartialFailure({ children }: { children: ReactNode }) {
  return (
    <p
      className="mb-3 rounded-lg border border-destructive/40 px-4 py-2 text-destructive text-sm"
      role="alert"
    >
      {children}
    </p>
  );
}
