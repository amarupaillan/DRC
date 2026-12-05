/**
 * PCB QA HTTP routes. Mounted once in `server.ts` as `PcbQaHttp.layer`.
 *
 * Seeded by PCBQA-C1 with the sample-data route only, so the panel can be built before the
 * engine exists. The real routes (`health`, `runs`, `run`, `report`, `comparisons`, see
 * `PCBQA_ROUTES`) belong to PCBQA-E1/E2: add them here and merge them into `layer`.
 */
import { PCBQA_ROUTES } from "@t3tools/contracts/pcbqa";
import { pcbQaExamples } from "@t3tools/contracts/pcbqa-examples";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";

import * as EnvironmentAuth from "../auth/EnvironmentAuth.ts";

const NO_STORE = { "cache-control": "no-store" };

/**
 * Raw routes get no automatic auth, so every PCB QA handler starts with this. It accepts the same
 * session the rest of the app uses (the paired browser's cookie).
 */
export const requireSession = Effect.gen(function* () {
  const request = yield* HttpServerRequest.HttpServerRequest;
  const auth = yield* EnvironmentAuth.EnvironmentAuth;
  const session = yield* auth.authenticateHttpRequest(request).pipe(Effect.option);
  return session._tag === "Some"
    ? null
    : HttpServerResponse.jsonUnsafe({ error: "unauthorized" }, { status: 401, headers: NO_STORE });
});

const examplesRoute = HttpRouter.add(
  "GET",
  PCBQA_ROUTES.examples,
  Effect.gen(function* () {
    const refused = yield* requireSession;
    if (refused) return refused;
    return HttpServerResponse.jsonUnsafe(pcbQaExamples, { headers: NO_STORE });
  }),
);

export const layer = Layer.mergeAll(examplesRoute);
