import Link from "next/link";
import { KomaIcon } from "@/components/icons/koma-icon";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { StartCodingAgentButton } from "@/components/workflows/start-coding-agent";
import { UserMenu } from "@/components/workflows/user-menu";

// Sections without a page yet have no href
const SECTIONS = [
  { value: "workflows", label: "Workflows", href: "/" },
  { value: "projects", label: "Projects", href: "/projects" },
  { value: "agents", label: "Agents", href: null },
  { value: "docs", label: "Docs", href: null },
] as const;

const TAB_CLASS =
  "whitespace-nowrap rounded-lg border-none bg-transparent px-2 py-1 font-medium text-muted-foreground text-sm hover:bg-primary/20 hover:text-foreground data-[state=active]:bg-transparent! data-[state=active]:text-foreground";

/** Header of the pages outside the editor */
export function AppHeader({ section }: { section: "workflows" | "projects" }) {
  return (
    <header className="border-b">
      <div className="mx-auto flex h-16 items-center justify-between gap-2 px-4 sm:px-6">
        <Link className="flex items-center gap-3 font-semibold" href="/">
          <KomaIcon
            className="h-16 w-24 rounded text-left"
            text={["Agent", "Flows"]}
          />
        </Link>

        <Tabs className="min-w-0 overflow-x-auto" value={section}>
          <TabsList className="flex gap-1 border-none bg-transparent sm:gap-4">
            {SECTIONS.map(({ value, label, href }) =>
              href ? (
                <TabsTrigger
                  asChild
                  className={TAB_CLASS}
                  key={value}
                  value={value}
                >
                  <Link href={href}>{label}</Link>
                </TabsTrigger>
              ) : (
                <TabsTrigger
                  className={`${TAB_CLASS} hidden sm:inline-flex`}
                  disabled
                  key={value}
                  value={value}
                >
                  {label}
                </TabsTrigger>
              )
            )}
          </TabsList>
        </Tabs>

        <div className="flex items-center justify-center gap-4">
        
          <UserMenu />
        </div>
      </div>
    </header>
  );
}
