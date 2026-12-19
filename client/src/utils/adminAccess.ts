export type AdminRouteDecision = "loading" | "login" | "forbidden" | "allowed";

export function getAdminRouteDecision(
  loading: boolean,
  isAuthenticated: boolean,
  role: string | null,
): AdminRouteDecision {
  if (loading) return "loading";
  if (!isAuthenticated) return "login";
  return role === "admin" ? "allowed" : "forbidden";
}
