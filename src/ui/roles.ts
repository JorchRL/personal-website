// The anchor of a role on /about ("Roles I'd fit in a team").

import { headingId } from "@/content/slug";

export function roleId(role: string): string {
  return `role-${headingId(role)}`;
}
