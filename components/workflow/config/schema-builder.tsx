"use client";

import { Plus, Trash2 } from "lucide-react";
import { nanoid } from "nanoid";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export type SchemaField = {
  id?: string;
  name: string;
  type: "string" | "number" | "boolean" | "array" | "object";
  itemType?: "string" | "number" | "boolean" | "object";
  fields?: SchemaField[];
  description?: string;
  default?: string | null;
};

type SchemaBuilderProps = {
  schema: SchemaField[];
  defaultValues?: Record<string, string | number | boolean | null>;
  onChange: (schema: SchemaField[]) => void;
  disabled?: boolean;
  level?: number;
  config?: {
   showDefault?: boolean;
   showDescription?: boolean;
   showType?: boolean;
   showName?: boolean;
  };
};

export function SchemaBuilder({
  schema,
  defaultValues,
  onChange,
  disabled,
  level = 0,
  config = {
    showDefault: false,
    showDescription: true,
    showType: true,
    showName: true,
  },
}: SchemaBuilderProps) {
  const addField = () => {
    onChange([...schema, { id: nanoid(), name: "", type: "string", default: defaultFieldValue as string | null }]);
  };
  const defaultFieldValue = defaultValues?.[schema.find((field) => field.name === "")?.name || ""] || null;

  const resetDependentFields = (
    field: SchemaField,
    type: SchemaField["type"]
  ): SchemaField => {
    const updated = { ...field };

    if (type !== "array") {
      updated.itemType = undefined;
    }
    if (type !== "object") {
      updated.fields = undefined;
    }
    if (type === "array" && !updated.itemType) {
      updated.itemType = "string";
    }
    if (type === "object" && !updated.fields) {
      updated.fields = [];
    }

    return updated;
  };

  const updateField = (index: number, updates: Partial<SchemaField>) => {
    const newSchema = [...schema];
    newSchema[index] = { ...newSchema[index], ...updates };

    // Reset dependent fields when type changes
    if (updates.type) {
      newSchema[index] = resetDependentFields(newSchema[index], updates.type);
    }

    onChange(newSchema);
  };

  const removeField = (index: number) => {
    onChange(schema.filter((_, i) => i !== index));
  };

  const updateNestedFields = (index: number, fields: SchemaField[]) => {
    const newSchema = [...schema];
    newSchema[index].fields = fields;
    onChange(newSchema);
  };

  const indentClass = level > 0 ? "ml-4 border-l-2 border-muted pl-4" : "";

  return (
    <div className={`space-y-3 w-full ${indentClass}`}>
      {schema.map((field, index) => {
        const fieldId = field.id || `field-${level}-${index}`;
        const fieldDefault = defaultValues?.hasOwnProperty(field.name) ? defaultValues[field.name] : null;
        return (
          <div className="space-y-2 rounded-md border p-3" key={fieldId}>
            <div className="flex gap-2 w-full">
              {config.showName && 
              <div className="flex-1 space-y-2 w-full">
                <Label
                  className="ml-1"
                  htmlFor={`field-name-${level}-${index}`}
                >
                  Property Name
                </Label>
                
                <Input
                  disabled={disabled}
                  id={`field-name-${level}-${index}`}
                  onChange={(e) => updateField(index, { name: e.target.value })}
                  placeholder="propertyName"
                  value={field.name}
                  className="w-full"
                />
              </div>

              }
              
              {config.showType && <div className="flex-1 space-y-2 w-full">
                <Label
                  className="ml-1"
                  htmlFor={`field-type-${level}-${index}`}
                >
                  Type
                </Label>
                <Select
                  disabled={disabled}
                  onValueChange={(value: SchemaField["type"]) =>
                    updateField(index, {
                      type: value as SchemaField["type"],
                    })
                  }
                  value={field.type}
                >
                  <SelectTrigger
                    className="w-full"
                    id={`field-type-${level}-${index}`}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="string">String</SelectItem>
                    <SelectItem value="number">Number</SelectItem>
                    <SelectItem value="boolean">Boolean</SelectItem>
                    <SelectItem value="array">Array</SelectItem>
                    <SelectItem value="object">Object</SelectItem>
                  </SelectContent>
                </Select>
              </div>}
              <div className="flex items-end">
                <Button
                  disabled={disabled}
                  onClick={() => removeField(index)}
                  size="icon"
                  variant="ghost"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </div>

      
            {field.type === "array" && (
              <div className="space-y-2 w-full">
                <Label
                  className="ml-1"
                  htmlFor={`field-item-type-${level}-${index}`}
                >
                  Array Item Type
                </Label>
                <Select
                  disabled={disabled}
                  onValueChange={(value: string) =>
                    updateField(index, {
                      itemType: value as SchemaField["itemType"],
                    })
                  }
                  value={field.itemType || "string"}
                >
                  <SelectTrigger
                    className="w-full"
                    id={`field-item-type-${level}-${index}`}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="string">String</SelectItem>
                    <SelectItem value="number">Number</SelectItem>
                    <SelectItem value="boolean">Boolean</SelectItem>
                    <SelectItem value="object">Object</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}

            {field.type === "object" && (
              <div className="mt-2">
                <Label className="mb-2 block">Object Properties</Label>
                <SchemaBuilder
                  defaultValues={{}}
                  disabled={disabled}
                  level={level + 1}
                  onChange={(fields) => updateNestedFields(index, fields)}
                  schema={field.fields || []}
                />
              </div>
            )}

            {field.type === "array" && field.itemType === "object" && (
              <div className="mt-2">
                <Label className="mb-2 block">Array Item Properties</Label>
                <SchemaBuilder
                
                  defaultValues={{}}
                  disabled={disabled}
                  level={level + 1}
                  onChange={(fields) => updateNestedFields(index, fields)}
                  schema={field.fields || []}
                />
              </div>
            )}

            {config.showDescription && <div className="space-y-2 w-full">
              <Label className="ml-1" htmlFor={`field-desc-${level}-${index}`}>
                Description (optional)
              </Label>
              <Input
                disabled={disabled}
                id={`field-desc-${level}-${index}`}
                onChange={(e) =>
                  updateField(index, { description: e.target.value, default: fieldDefault as string | null })
                }
                placeholder="Description for the AI"
                value={field.description || ""}
                className="w-full"
              />
            </div>
            }
             {config.showDefault && <div className="space-y-2 mt-4">
              <Label className="ml-1" htmlFor={`field-default-${level}-${index}`}>
                Default value
              </Label>
              <Input
                disabled={disabled}
                id={`field-default-${level}-${index}`}
                onChange={(e) =>
                  updateField(index, { default: e.target.value })
                }
                placeholder="default value for the property"
                value={field.default || fieldDefault as string | null || ""}
              />
            </div>}
          </div>

        );
      })}

      <Button
        className="w-full"
        disabled={disabled}
        onClick={addField}
        type="button"
        variant="outline"
      >
        <Plus className="size-4" />
        Add Property
      </Button>
    </div>
  );
}
