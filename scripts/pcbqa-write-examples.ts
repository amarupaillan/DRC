// Writes `pcbqa/examples/*.json` from `packages/contracts/src/pcbqaExamples.ts`.
// Run from the repo root: node scripts/pcbqa-write-examples.ts
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import {
  pcbQaExampleComparison,
  pcbQaExampleRunA,
  pcbQaExampleRunB,
  pcbQaExampleRunNotExecuted,
  pcbQaExampleRunToolError,
} from "../packages/contracts/src/pcbqaExamples.ts";

const outDir = NodePath.join(import.meta.dirname, "..", "pcbqa", "examples");
NodeFS.mkdirSync(outDir, { recursive: true });

const files: ReadonlyArray<readonly [string, unknown]> = [
  ["run-a-findings.json", pcbQaExampleRunA],
  ["run-b-no-findings.json", pcbQaExampleRunB],
  ["run-tool-error.json", pcbQaExampleRunToolError],
  ["run-erc-not-executed.json", pcbQaExampleRunNotExecuted],
  ["comparison-a-b.json", pcbQaExampleComparison],
];

for (const [name, value] of files) {
  NodeFS.writeFileSync(NodePath.join(outDir, name), `${JSON.stringify(value, null, 2)}\n`);
  console.log(`wrote pcbqa/examples/${name}`);
}
