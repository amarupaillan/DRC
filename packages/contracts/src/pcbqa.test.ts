import { describe, expect, it } from "@effect/vitest";
import * as Schema from "effect/Schema";

import { PcbQaComparison, PcbQaExamples, PcbQaRun } from "./pcbqa.ts";
import {
  pcbQaExampleComparison,
  pcbQaExampleRunA,
  pcbQaExampleRunB,
  pcbQaExampleRunNotExecuted,
  pcbQaExampleRunToolError,
  pcbQaExamples,
} from "./pcbqaExamples.ts";

const decodeRun = Schema.decodeUnknownSync(PcbQaRun);
const decodeComparison = Schema.decodeUnknownSync(PcbQaComparison);
const decodeExamples = Schema.decodeUnknownSync(PcbQaExamples);

// What goes over HTTP is JSON, so decode what a client would actually receive.
const overTheWire = (value: unknown): unknown => JSON.parse(JSON.stringify(value));

describe("pcbqa contract", () => {
  it("decodes every sample run after a JSON round trip", () => {
    for (const run of [
      pcbQaExampleRunA,
      pcbQaExampleRunB,
      pcbQaExampleRunToolError,
      pcbQaExampleRunNotExecuted,
    ]) {
      expect(decodeRun(overTheWire(run)).runId).toBe(run.runId);
    }
  });

  it("decodes the sample comparison and the examples bundle", () => {
    expect(decodeComparison(overTheWire(pcbQaExampleComparison)).comparable).toBe(true);
    expect(decodeExamples(overTheWire(pcbQaExamples)).runs).toHaveLength(4);
  });

  it("labels all sample data as sample data", () => {
    expect(pcbQaExamples.runs.every((run) => run.isSampleData)).toBe(true);
    expect(pcbQaExamples.runs.every((run) => run.engine.version === "SAMPLE")).toBe(true);
    expect(pcbQaExampleComparison.isSampleData).toBe(true);
  });

  it("keeps a tool error and a skipped check apart from a clean result", () => {
    expect(pcbQaExampleRunToolError.result).toBe("tool_error");
    expect(pcbQaExampleRunToolError.toolError?.kind).toBe("timeout");
    expect(pcbQaExampleRunNotExecuted.result).toBe("not_executed");
    expect(pcbQaExampleRunNotExecuted.notExecutedReason).not.toBeNull();
    expect(pcbQaExampleRunB.result).toBe("no_findings");
  });

  it("rejects a result the contract does not define", () => {
    expect(() =>
      decodeRun({ ...(overTheWire(pcbQaExampleRunB) as object), result: "passed" }),
    ).toThrow();
  });

  it("points resolved sample findings at the run that verified them", () => {
    const [finding] = pcbQaExampleRunA.findings;
    expect(finding?.verification).toEqual({ status: "resolved", verifiedByRunId: "sample-run-b" });
    expect(pcbQaExampleComparison.items[0]?.fingerprint).toBe(finding?.fingerprint);
  });
});
