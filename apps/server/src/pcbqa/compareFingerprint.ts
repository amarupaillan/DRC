// @effect-diagnostics nodeBuiltinImport:off - A pure, synchronous hash; no Effect service is in scope here.
import * as NodeCrypto from "node:crypto";

interface FingerprintItem {
  readonly uuid: string | null;
  readonly description: string;
}

// Descriptions are localized by the engine and carry measurements, so they only stand in for a
// missing uuid, with the numbers taken out.
const itemIdentity = (item: FingerprintItem): string =>
  item.uuid ?? `desc:${item.description.replace(/-?\d+(?:[.,]\d+)?/g, "#")}`;

/** The one implementation of the fingerprint recipe in `docs/pcbqa/CONTRACT.md`. */
export function pcbQaFindingFingerprint(input: {
  readonly ruleCode: string;
  readonly items: ReadonlyArray<FingerprintItem>;
}): string {
  const identities = input.items.map(itemIdentity).toSorted();
  return NodeCrypto.createHash("sha256")
    .update([input.ruleCode, ...identities].join("\n"))
    .digest("hex");
}
