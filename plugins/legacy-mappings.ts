/**
 * Legacy Action Mappings
 *
 * This file maps old action type names to new namespaced action IDs.
 * Used for backward compatibility with existing workflows.
 *
 * Format: "Old Label" -> "plugin-type/action-slug"
 *
 * TODO: Remove this file once all workflows have been migrated to the new format.
 */
export const LEGACY_ACTION_MAPPINGS: Record<string, string> = {
  // Firecrawl
  Scrape: "firecrawl/scrape",
  Search: "firecrawl/search",

  // AI Gateway
  "Generate Text": "ai-gateway/generate-text",
  "Generate Image": "ai-gateway/generate-image",

  // Resend
  "Send Email": "resend/send-email",

  // Slack
  "Send Slack Message": "slack/send-message"
};


/**
 * Settings that were renamed so every action uses the same name for the same
 * value: projectKey, repositoryUrl and baseBranch. Several old settings are
 * joined with a slash.
 *
 * Format: "plugin-type/action-slug" -> new key -> old keys
 */
export const LEGACY_CONFIG_KEYS: Record<string, Record<string, string[]>> = {
  "ai-gateway/explore-code": { baseBranch: ["exploreBranch"] },

  "bitbucket/get-file-content": { repositoryUrl: ["repoSlug"] },
  "bitbucket/list-commits": {
    repositoryUrl: ["repoSlug"],
    baseBranch: ["branch"],
  },
  "bitbucket/create-branch": {
    repositoryUrl: ["repoSlug"],
    baseBranch: ["target"],
  },
  "bitbucket/list-pull-requests": { repositoryUrl: ["repoSlug"] },
  "bitbucket/get-pull-request": { repositoryUrl: ["repoSlug"] },
  "bitbucket/create-pull-request": {
    repositoryUrl: ["repoSlug"],
    baseBranch: ["destinationBranch"],
  },
  "bitbucket/add-pull-request-comment": { repositoryUrl: ["repoSlug"] },
  "bitbucket/merge-pull-request": { repositoryUrl: ["repoSlug"] },

  "github/create-issue": { repositoryUrl: ["owner", "repo"] },
  "github/list-issues": { repositoryUrl: ["owner", "repo"] },
  "github/get-issue": { repositoryUrl: ["owner", "repo"] },
  "github/update-issue": { repositoryUrl: ["owner", "repo"] },
};
