export type Role = "technical_team" | "administrator" | "station_operator";

/** Display label for the header's role badge and account menu. */
export const ROLE_LABELS: Record<Role, string> = {
  technical_team: "Tech Team",
  administrator: "Administrator",
  station_operator: "Operator",
};

/** What each role can really do. Used by the Admin table, form and CSV. */
export const ROLE_DESCRIPTIONS: Record<Role, string> = {
  technical_team: "Technical Team (full access)",
  administrator: "Administrator (users and settings)",
  station_operator: "Station Operator (own stations)",
};
