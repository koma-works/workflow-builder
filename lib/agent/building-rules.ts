import "server-only";

import { generateAIActionPrompts } from "@/plugins";

/** What a workflow can be made of, for changes to the canvas */
export function getBuildingRules(): string {
  return `How workflows are built, for change_workflow:
- A workflow has exactly 1 trigger, and every other step is reached from it through connections. Steps run in the order of the connections. New steps are placed on the canvas by themselves, so only use move_step when the person asks for another layout.
- Connect each new step in the same call. To put a step between 2 others, disconnect those 2 first. When you remove a step from the middle, connect the ones around it.
- Change only what was asked. Keep the ids of the steps. In update_step, give only the settings that change.
- A setting can use the output of an earlier step as {{@stepId:Label.field}}, with that step's id and exact label.
- All settings are strings, also JSON and numbers.
- Never invent addresses, keys, channels or ids. Leave such a setting out and tell the person what they have to fill in. The connection of a step to its service is chosen by the page, so never set integrationId.
- askFirst "true" makes a run wait for a yes before the step. Only change it when the person asks for that.

Triggers:
- Manual: {"triggerType": "Manual"}
- Webhook: {"triggerType": "Webhook"}
  Its inputs are in "webhookSchema", a JSON string such as "[{\\"name\\":\\"repository_url\\",\\"type\\":\\"string\\"}]". For a project, repository or ticket, use exactly these names: project_key, repository_url, base_branch, repositories (type "array"), ticket_id, ticket_title, ticket_description, ticket_url, ticket_source ("jira", or "custom" for a ticket that only exists in this app)
- Schedule: {"triggerType": "Schedule", "scheduleCron": "0 9 * * *"}

Built-in actions:
- Database Query: {"actionType": "Database Query", "dbQuery": "SELECT * FROM table"}
- HTTP Request: {"actionType": "HTTP Request", "httpMethod": "POST", "endpoint": "https://api.example.com", "httpHeaders": "{}", "httpBody": "{}"}
- Condition: {"actionType": "Condition", "condition": "{{@stepId:Label.field}} === 'value'"}
  The steps after it only run when it is true. For if and else, use 2 conditions next to each other, one for each case.
- Data Mapper: {"actionType": "Data Mapper", "mapperList": "{{@stepId:Label.listField}}", "mapperOutput": "text", "mapperTemplate": "- {{item.fieldName}}: {{item.otherField || fallback}}"}
  Loops through a list and maps every item. The output field is "text". For a list of objects, use "mapperOutput": "list" and "mapperFields": "newName: {{item.fieldName}}\\notherName: {{item.otherField}}" instead of mapperTemplate. The output field is then "items".
- Update Ticket: {"actionType": "Update Ticket", "ticketReference": "{{@triggerId:Label.ticket_url}}", "ticketStatus": "In Progress", "ticketComment": "Text"}
  Only for custom tickets. Jira steps fail for those, and this one fails for Jira tickets. ticketStatus is To Do, In Progress or Done. Leave out what should not change.
- Save Diagram: {"actionType": "Save Diagram", "diagramJson": "{{@drawId:Label.diagram}}"}
  Adds a new diagram to the Diagrams page. Use the diagram of coding-agents/draw-architecture. The output fields are id, title and url.

Actions of services:
${generateAIActionPrompts()}`;
}
