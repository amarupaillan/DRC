import { PCBQA_ROUTES, PcbQaExamples } from "@t3tools/contracts/pcbqa";
import * as Schema from "effect/Schema";

import { resolvePrimaryEnvironmentHttpUrl } from "~/environments/primary/target";

const decodeExamples = Schema.decodeUnknownSync(PcbQaExamples);

/** Sample data from the server. Decoded against the contract, so a drifted shape fails loudly. */
export async function fetchPcbQaExamples(signal?: AbortSignal): Promise<PcbQaExamples> {
  const response = await fetch(resolvePrimaryEnvironmentHttpUrl(PCBQA_ROUTES.examples), {
    credentials: "include",
    ...(signal ? { signal } : {}),
  });
  if (!response.ok) {
    throw new Error(`PCB QA examples request failed with HTTP ${response.status}`);
  }
  return decodeExamples(await response.json());
}
