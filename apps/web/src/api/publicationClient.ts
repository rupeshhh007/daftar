import type { components } from "@daftar/contracts";
import { teamRequest } from "./teamClient";
export type PublicationStatus = components["schemas"]["PublicationStatus"];
export const publicationApi = {
  stop: (build: string) => teamRequest(`/team-builds/${build}/publication/stop`, "POST"),
  status: (build: string) => teamRequest<PublicationStatus>(`/team-builds/${build}/publication`),
  approve: (build: string, patch_digest: string, verification_id: string, approval_digest: string, resume: boolean) =>
    teamRequest(`/team-builds/${build}/publication${resume ? "/resume" : ""}`, "POST", { patch_digest, verification_id, approval_digest, publish_approved: true }),
};
