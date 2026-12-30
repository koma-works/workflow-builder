# add-a-feature.md

---
name: add-a-feature
description: Procedure for adding a small feature. Use when the request asks for new behavior, such as a new control, a button, or a visual change.
---

# Adding a small feature

1. Get the behavior. Restate what the user should be able to see or do once the feature exists. If the request is vague, ask before writing code.
2. Check the scope. If the change touches more than a few files or needs a new dependency, say so and confirm before continuing.
3. Read before writing. Find the code that handles similar behavior and follow its patterns.
4. Keep docs in sync. If the feature changes something users see, update the README or any docs that describe it.
5. Implement it. Make the smallest change that delivers the behavior.
6. Verify. Run the tests, and check every place the changed behavior appears.