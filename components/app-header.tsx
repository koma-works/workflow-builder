import Link from "next/link";
import { BrandLogo } from "@/brand/logo";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { UserMenu } from "@/components/workflows/user-menu";

const SECTIONS = [
  { value: "workflows", label: "Workflows", href: "/" },
  { value: "projects", label: "Projects", href: "/projects" },
  { value: "tickets", label: "Tickets", href: "/tickets" },
  { value: "diagrams", label: "Diagrams", href: "/diagrams" },
  { value: "docs", label: "Docs", href: "/docs/architecture" },
] as const;

const TAB_CLASS =
  "whitespace-nowrap rounded-lg border-none bg-transparent px-1 py-1 max-sm:flex-none font-medium text-muted-foreground text-xs sm:px-2 sm:text-sm hover:bg-primary/20 hover:text-foreground data-[state=active]:bg-transparent! data-[state=active]:text-foreground";

/** Header of the pages outside the editor */
export function AppHeader({
  section,
}: {
  section: (typeof SECTIONS)[number]["value"];
}) {
  return (
    <header className="border-b">
      <div className="mx-auto flex items-center justify-between gap-2 px-4 sm:px-6">
        <Link className="flex items-center gap-3 font-semibold" href="/">
          <BrandLogo text={["Dev", "Fac."]} />
        </Link>

        <Tabs className="min-w-0 overflow-x-auto" value={section}>
          <TabsList className="flex gap-0 border-none bg-transparent sm:gap-4">
            {SECTIONS.map(({ value, label, href }) => (
              <TabsTrigger
                asChild
                className={TAB_CLASS}
                key={value}
                value={value}
              >
                <Link href={href}>{label}</Link>
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>

        <div className="flex items-center justify-center gap-4">
          <UserMenu />
        </div>
      </div>
    </header>
  );
}
