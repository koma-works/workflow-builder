# JIRA ticket to Pull Request

## Stages

- Intake
- Validate
- Plan
- Code
- Test
- Document
- Approve

## Flow

```mermaid
flowchart TD
    subgraph S1["1. Intake"]
        A["JIRA ticket"] --> B["Webhook sent with ticket_id"]
    end

    subgraph S2["2. Validate"]
        C["Get ticket from JIRA"] --> D{"Details clear?"}
        E["Add questions to the ticket as comments"] --> F["Questions answered on the ticket"]
    end

    subgraph S3["3. Plan (Vercel Sandbox)"]
        G["Read the ticket and codebase"] --> H["Plan the exact implementation"]
        H --> I["Write the plan to the ticket"]
        I --> J{"Engineer approves the plan?"}
    end

    subgraph S4["4. Code (Vercel Sandbox)"]
        K["Start Claude agent"] --> L["Create or reuse the ticket branch"]
        L --> M["Implement or fix, then push"]
        M --> N["Open or update the PR"]
    end

    subgraph S5["5. Test"]
        O["Test the PR against the acceptance criteria"] --> P["Write the test result to the PR as a comment"]
        P --> Q{"Criteria met?"}
        R{"Retry rounds left?"}
    end

    subgraph S6["6. Document"]
        T["Document the new feature"] --> U["Update outdated docs"]
    end

    subgraph S7["7. Approve"]
        V{"Human approves the PR?"}
        W(["Merge into the default branch"])
    end

    X["Stop and hand over to an engineer"]

    B --> C
    D -- "No" --> E
    F -- "Triggers again" --> C
    D -- "Yes" --> G
    J -- "Changes needed" --> G
    J -- "Yes" --> K
    N --> O
    Q -- "No" --> R
    R -- "Yes, fix and retest" --> K
    R -- "No, max reached" --> X
    Q -- "Yes" --> T
    U --> V
    V -- "Changes needed" --> K
    V -- "Yes" --> W

    classDef human fill:#fff3cd,stroke:#b58100,color:#3d2c00
    class F,J,V,X human
```

Yellow steps need a person.

## JIRA ticket sync

The JIRA ticket always shows the current stage. It moves forward when a stage passes and back when work returns to an earlier stage.

```mermaid
stateDiagram-v2
    [*] --> Intake
    Intake --> Validate: Webhook received
    Validate --> Validate: Questions answered
    Validate --> Plan: Details clear
    Plan --> Plan: Plan changes needed
    Plan --> Code: Engineer approves plan
    Code --> Test: PR opened or updated
    Test --> Code: Criteria not met
    Test --> Document: Criteria met
    Document --> Approve: Docs updated
    Approve --> Code: PR changes needed
    Approve --> [*]: Merged
```

## Stage details

| Stage | What happens | Written to | Moves on when |
| --- | --- | --- | --- |
| Intake | A webhook is sent with `ticket_id` | | Webhook is received |
| Validate | Gets the ticket and checks that the details are clear | Questions as ticket comments | Nothing is unclear |
| Plan | Reads the codebase and ticket in Vercel Sandbox and plans the exact implementation | Plan on the ticket | An engineer approves the plan |
| Code | A Claude agent in Vercel Sandbox works in a new branch and pushes it | Branch and PR | The PR is open |
| Test | Tests the PR against the acceptance criteria, and returns to Code until fixed or the maximum rounds are used | Test result as a PR comment | All criteria are met |
| Document | Documents the new feature and updates outdated docs | Docs | Docs are up to date |
| Approve | A human reviews the PR | Default branch | The PR is approved and merged |

## Proposed templates

The three templates share the ticket key and the acceptance criteria numbers (AC1, AC2 and so on), so each criterion can be followed from the ticket to the test report and the PR. The values below are made-up examples.

### JIRA ticket

The requester fills in everything down to **Open questions**. The Validate and Plan stages add their results as comments.

**Fields**

| Field | Example | Required |
| --- | --- | --- |
| Key | PROJ-123 | Set by JIRA |
| Type | Story | Yes |
| Summary | Let users export their orders as CSV | Yes |
| Priority | Medium | Yes |
| Repository | `https://bitbucket.org/example/shop-web` | Yes |
| Base branch | `main` | No, the repository's default is used |

**Description**

```markdown
## Goal
As a shop manager, I want to export orders as CSV, so that I can share them with accounting.

## Current behavior
Orders can only be viewed in the order list.

## Expected behavior
An Export button in the order list downloads the orders that match the current filters.

## Acceptance criteria
- AC1: Given filtered orders, when I click Export, then the CSV contains only those orders.
- AC2: The CSV has the columns order number, date, customer, total and status.
- AC3: Given no matching orders, the Export button is disabled.

## Out of scope
- Excel and PDF export
- Scheduled exports

## Design and references
- Link to design, API docs or related tickets

## Open questions
- None
```

**Validate comment, only when something is unclear**

```markdown
## Questions before work can start
Reply with the question number and your answer.

1. Should the export include cancelled orders?
   - [ ] Yes
   - [ ] No
2. Is there a limit on how many orders can be exported at once?
```

**Plan comment**

```markdown
## Implementation plan
**Approach:** Add an export endpoint that reuses the order list filters, and a button that calls it.

**Changes**
1. `api/orders/export`: new endpoint that returns the CSV
2. `components/order-list`: Export button with a disabled state

**Tests**
- AC1, AC2: API test with filtered orders
- AC3: UI test with an empty list

**Docs to update:** `docs/orders.md`
**Risks:** Large exports could be slow.

- [ ] Approved by an engineer
```

### Test report

Posted on the PR as a comment after every test round.

```markdown
## Test report: PROJ-123, round 2 of 3
**Result:** Failed, going back to Code
**Commit:** `a1b2c3d`

### Acceptance criteria
| ID | Criterion | Result | Evidence |
| --- | --- | --- | --- |
| AC1 | CSV contains only the filtered orders | Passed | `export.test.ts` |
| AC2 | CSV has the required columns | Passed | `export.test.ts` |
| AC3 | Export is disabled when there are no orders | Failed | Button stays active |

### Checks
| Check | Result |
| --- | --- |
| Build | Passed |
| Type check and lint | Passed |
| Automated tests | 1 of 48 failed |

### Problems to fix
1. **AC3: Export stays active with no orders**
   - **Steps:** Filter by a date with no orders.
   - **Expected:** The button is disabled.
   - **Actual:** The button downloads an empty file.

### Not tested
- Exports of more than 10,000 orders

### Fixed since the last round
- AC2: the status column was missing
```

### PR description

Title: `PROJ-123: Let users export their orders as CSV`

```markdown
## Summary
Shop managers can now export the filtered order list as CSV.

**Ticket:** [PROJ-123](https://example.atlassian.net/browse/PROJ-123)

## What changed
- New endpoint that returns the filtered orders as CSV
- Export button in the order list, disabled when there are no orders

## Acceptance criteria
- [x] AC1: CSV contains only the filtered orders
- [x] AC2: CSV has the required columns
- [x] AC3: Export is disabled when there are no orders

## How to test
1. Open the order list and filter by date.
2. Click Export and check the downloaded file.

## Differences from the plan
None

## Risks and rollback
- **Risk:** Large exports could be slow.
- **Migrations or new settings:** None
- **Rollback:** Revert this PR.

## Documentation
- Updated `docs/orders.md`

## Reviewer checklist
- [ ] The change matches the ticket and the approved plan
- [ ] The latest test report passed
- [ ] The docs are correct
```

The Code stage opens the PR with this description. The Test stage ticks the acceptance criteria as they pass, and the Document stage fills in **Documentation**.
