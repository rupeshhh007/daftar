import type { components } from "@daftar/contracts";
import { teamRequest } from "./teamClient";
export type Verification = components["schemas"]["VerificationResponse"];
export type VerificationStatus = components["schemas"]["VerificationStatus"];
export const verificationApi = {
  artifactUrl: (id: string, artifact: string) => `${import.meta.env.VITE_API_URL || "/api/v1"}/team-verifications/${id}/artifacts/${artifact}`,
  status: (build: string) => teamRequest<VerificationStatus>(`/team-builds/${build}/verification`),
  get: (id: string) => teamRequest<Verification>(`/team-verifications/${id}`),
  launch: (build: string, key: string, execution_backend: "vercel" | "local_docker" = "vercel") => teamRequest<Verification>(`/team-builds/${build}/verification`, "POST", { idempotency_key: key, source_transfer_approved: true, execution_backend }),
  cancel: (id: string) => teamRequest<Verification>(`/team-verifications/${id}/cancel`, "POST"),
};
