"use client";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";

import { SchemaBuilder, SchemaField } from "@/components/workflow/config/schema-builder";
import { useState } from "react";
import { useEffect } from "react";

import { useLocalStorage, useReadLocalStorage } from "usehooks-ts";

export function EnvSheet() {

  const [defaultValues, setDefaultValues] = useState<Record<string, any>>({
    project_id: "",
    repository_url: "",
    branch: "",
    ticket_id: "",
  } as Record<string, any>);
  const localStorageDefaultValues = useReadLocalStorage<Record<string, any>>("work-box-defaults");

  const [_, setLocalStorageDefaultValues] = useLocalStorage("work-box-defaults", {
    project_id: "",
    repository_url: "",
    branch: "",
    ticket_id: "",
  } as Record<string, any>);

  useEffect(() => {

    if (localStorageDefaultValues) {
      console.log(localStorageDefaultValues);
    }
  }, [localStorageDefaultValues]);



  return (
        <Sheet>
              <SheetTrigger className="flex flex-row gap-2 justify-center items-center rounded-full text-secondary-foreground text-center hover:text-primary/90">
              
                
                  Configure



              </SheetTrigger>
              <SheetContent className="flex flex-col gap-4">
                <SheetHeader>
                  <SheetTitle>Default values</SheetTitle>
                  <SheetDescription>
                    Configure the default values for your workflows. These will be used as the default values for new workflows and are session based, they will not be saved to the database.
                  </SheetDescription>
                </SheetHeader>
                <div className="flex flex-col gap-4 px-6">
                  <div className="flex flex-col gap-3 justify-between items-start">
                    <Label>Default value</Label>

                    <SchemaBuilder config={{ showDefault: true, showDescription: false, showType: false, showName: true }} defaultValues={defaultValues} schema={[
                      {
                        name: "project_id",
                        type: "string",
                        description: "The ID of the project",

                        default:localStorageDefaultValues?.project_id || ""
                      },
                       {
                        name: "repository_url",
                        type: "string",
                        description: "The ID of the repository",

                        default:localStorageDefaultValues?.repository_url || ""
                      },

                      {
                        name: "branch",
                        type: "string",
                        description: "The name of the branch",

                        default:localStorageDefaultValues?.branch || ""
                      },

                      {
                        name: "ticket_id",
                        type: "string",
                        description: "The ID of the ticket",

                        default:localStorageDefaultValues?.ticket_id || ""
                      },
                    ]} onChange={function (schema: SchemaField[]): void {


                        setLocalStorageDefaultValues({
                          ...localStorageDefaultValues || {},
                          ...schema.reduce((acc, field) => {
                            if (field.default) {
                              acc[field.name] = field.default;
                            }
                            return acc;
                          }, {} as Record<string, any>),
                        });
                       
                        setDefaultValues({
                            ...schema,

                          project_id: schema.find((field) => field.name === "project_id")?.default || "",
                          repository_url: schema.find((field) => field.name === "repository_url")?.default || defaultValues.repository_url || "",
                          branch: schema.find((field) => field.name === "branch")?.default || defaultValues.branch || "",
                          ticket_id: schema.find((field) => field.name === "ticket_id")?.default || defaultValues.ticket_id || "",
                        });
                    } } />
                    
                  </div>
                </div>
                <SheetFooter className="flex flex-row gap-2 justify-end">
                  <Button variant="destructive" onClick={() => {
                    window.localStorage.removeItem("work-box-defaults");
                    setDefaultValues({
                      project_id: "",
                      repository_url: "",
                      branch: "",
                      ticket_id: "",
                    });
                  }}>
                    Reset
                  </Button>
                  <Button variant="default" onClick={() => {
                    window.localStorage.setItem("work-box-defaults", JSON.stringify(defaultValues));
                    setDefaultValues({
                        ...defaultValues,
                    });
                  }}>
                    Save
                  </Button>
                </SheetFooter>
              </SheetContent>
            </Sheet>
  );
}