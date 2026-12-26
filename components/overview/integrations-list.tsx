import { getIntegration, getSortedIntegrationTypes } from "@/plugins";
import { Card } from "../ui/card";
import { IntegrationType } from "@/lib/types/integration";

/**
 * List of integrations available in the system
 * @returns {React.ReactNode} IntegrationsList component
 */
export function IntegrationsList(): React.ReactNode {
    return (<section aria-labelledby="workflows-heading" className="flex flex-col col-span-full absolute bottom-32 left-0 right-0 mx-auto max-w-6xl px-4 sm:px-6 bottom-0 ">

        <div className="flex flex-nowrap gap-4 overflow-x-auto">
            {getSortedIntegrationTypes().map((plugin: IntegrationType) => (
                <div className="flex-shrink-0 " key={plugin}>
                    <Card className="border shadow-none hover:shadow-md transition-shadow duration-300 bg-card hover:bg-card/80 justify-center items-center flex flex-col p-4 whitespace-nowrap ellipsis text-base bg-primary/10 text-secondary-foreground">


                        {getIntegration(plugin as IntegrationType)?.icon && (getIntegration(plugin as IntegrationType) as any)?.icon({ className: "size-6" }) as React.ReactNode}

                    </Card>
                </div>
            ))}
        </div>
    </section>)
}