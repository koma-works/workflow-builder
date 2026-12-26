/**
 * Name, addresses and preview image of this installation. The logo, fonts and
 * colors are next to this file. See docs/guides/fork-and-deploy.md.
 */
export const brand = {
  /** Used in page titles and link previews of workflows */
  name: "AI Workflow Builder",
  /** Browser title and description of all other pages */
  title: "Workflows - Factory",
  description: "Internal software factory utilities",
  /** Used in link previews when no address is set in the environment */
  url: "https://workflow.komaworks.dev",
  /**
   * Extra addresses that may sign people in, besides BETTER_AUTH_URL. Pages on
   * these addresses are trusted, so list only domains you control.
   */
  trustedOrigins: [
    "https://workflow.komaworks.dev",
    "https://workflow.konsa.ee",
  ],
  /** Link preview of private workflows, a file in public/ */
  socialImage: { path: "/github-social-preview.png", width: 1280, height: 640 },
};
