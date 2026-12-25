import Link from "next/link";

export default function DocsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div>
      <header>
        <div className="flex flex-row gap-2 justify-between items-center">
          <Link href="/overview" className="text-base font-medium text-secondary-foreground opacity-65 hover:text-primary">
            Back to Overview
          </Link>
        </div>
      </header>
      {children}
    </div>
  );
}