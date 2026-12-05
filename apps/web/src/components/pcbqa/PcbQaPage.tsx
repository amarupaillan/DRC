// Seeded by PCBQA-C1 as a wiring check through the real HTTP path. The four views (carga,
// ejecución, hallazgo, comparación A/B) belong to PCBQA-A1/A2 and replace this body.
import type { PcbQaExamples } from "@t3tools/contracts/pcbqa";
import { T } from "gt-react";
import { useState } from "react";

import { Button } from "~/components/ui/button";

import { fetchPcbQaExamples } from "./api";

type LoadState =
  | { readonly status: "idle" }
  | { readonly status: "loading" }
  | { readonly status: "failed"; readonly message: string }
  | { readonly status: "loaded"; readonly examples: PcbQaExamples };

export function PcbQaPage() {
  const [state, setState] = useState<LoadState>({ status: "idle" });

  const loadExamples = () => {
    setState({ status: "loading" });
    fetchPcbQaExamples().then(
      (examples) => setState({ status: "loaded", examples }),
      (error: unknown) =>
        setState({
          status: "failed",
          message: error instanceof Error ? error.message : String(error),
        }),
    );
  };

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-6">
      <h1 className="text-xl font-semibold">
        <T>PCB QA</T>
      </h1>
      <div>
        <Button onClick={loadExamples} disabled={state.status === "loading"}>
          <T>Cargar datos de ejemplo</T>
        </Button>
      </div>
      {state.status === "failed" ? (
        <p role="alert" className="text-destructive">
          {state.message}
        </p>
      ) : null}
      {state.status === "loaded" ? (
        <>
          <p className="rounded-md border border-warning bg-warning-surface px-3 py-2 text-sm">
            <T>Datos de ejemplo. No provienen de una ejecución de kicad-cli.</T>
          </p>
          <ul className="flex flex-col gap-2">
            {state.examples.runs.map((run) => (
              <li key={run.runId} className="rounded-md border px-3 py-2 text-sm">
                <div className="font-medium">{run.revisionLabel}</div>
                <code className="text-muted-foreground">
                  {JSON.stringify({
                    checkType: run.checkType,
                    result: run.result,
                    findings: run.findings.length,
                  })}
                </code>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}
