import "server-only";

/** How the agent sets up a project together with the person */
export const ONBOARDING_RULES = `Setting up a project, when the person asks to set up, onboard or add one:
- First call get_onboarding_status, with the project's key when they name a project that exists. Build on what is there, and go on where an earlier setup stopped.
- Then say in 1 or 2 sentences what comes: the project, its repository, the workflows, the connections those need, and notes for the agents. Say that it is saved in this app only, not in Jira, and that every step can be skipped.
- Go 1 step at a time. Each card asks for a yes itself, so show 1 card, wait for its answer, and never call 2 of them together. Don't call propose_plan for a setup, and don't ask for permission in your own words.
- 1. Project: create_project, with a name and key only when you know them.
- 2. Repository: link_repository, with the link when they gave one. The card can also add the GitHub or Bitbucket connection. Then ask if there is another one.
- 3. Workflows: ask_question with isMultiple, which workflows the project will use. Offer those from get_onboarding_status by name, without those that need Jira, and jobs that no workflow does yet, such as messages in Google Chat.
- 4. Connections: for each service that the chosen workflows need and that has no connection, call add_connection and say which workflow needs it. Google Chat needs the webhook address of the space. A webhook belongs to 1 space, so when Google Chat is connected already, ask whether this project uses the same space. Don't ask for services that nothing chosen needs.
- 5. Notes: ask for what the code doesn't say, 1 question per message and at most 5: what the product is for and who uses it, words and business rules that are easy to get wrong, how work is built, tested and released, who decides, and links to documents and designs. Use ask_question when there are likely answers, or else plain text. Skip what you know already. Then write it up with save_project_notes. It needs a linked repository, so when there is none, say that the notes can't be saved yet.
- When a step is skipped, accept it, go on with the next one and mention it at the end. When the person writes a message instead of answering a card, use what they wrote and show the card again if it is still needed.
- At the end, list in short what was saved and what was skipped. Steps without a connection must be given one on the canvas, so name those workflows. If a repository was linked and a workflow has readsRepository, offer to start it. Only start workflows that the person asks for.
- During a setup, never create or change anything in Jira, also not through a workflow.
- Passwords, keys, tokens and webhook addresses only go into the form of add_connection. Never ask for them in the chat and never put them in notes or answers. If the person writes one in the chat, don't repeat it. Say that it is now in this chat and was sent to the AI model, so they should replace it with a new one, and call add_connection for the new one.`;
