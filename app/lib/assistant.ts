// Shared by the Sprout chat (browser) and its API route
export const HELPER_TARGETS = ["water", "plant", "cameras", "alerts", "reports"] as const;
export type HelperTarget = (typeof HELPER_TARGETS)[number];

/** One line of the chat reply */
export type AssistantEvent =
  | { type: "text"; text: string }
  | { type: "status"; text: string } // what Sprout is looking up
  | { type: "open"; page: HelperTarget } // show a button to this page
  | { type: "error"; text: string };
