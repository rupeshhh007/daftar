import type { components } from "@daftar/contracts";
import { teamRequest } from "./teamClient";
export type Verification = components["schemas"]["VerificationResponse"];
export type VerificationStatus = components["schemas"]["VerificationStatus"];
export const verificationApi = {
  status: (build: string) => teamRequest<VerificationStatus>(`/team-builds/${build}/verification`),
  get: (id: string) => teamRequest<Verification>(`/team-verifications/${id}`),
  launch: (build: string, key: string) => teamRequest<Verification>(`/team-builds/${build}/verification`, "POST", { idempotency_key: key, source_transfer_approved: true }),
  cancel: (id: string) => teamRequest<Verification>(`/team-verifications/${id}/cancel`, "POST"),
};
