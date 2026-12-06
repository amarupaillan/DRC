import { sha256 } from './hash';

export interface FingerprintItem {
  description: string;
  uuid: string | null;
}

/**
 * Identidad de un item: su `uuid`; si no trae, su descripción sin valores numéricos.
 * Se quitan cifras con punto o coma decimal: el motor escribe `0.2000` o `0,2000` según el idioma del sistema.
 */
export function itemIdentity(item: FingerprintItem): string {
  if (item.uuid) return item.uuid;
  return item.description.replace(/-?\d+(?:[.,]\d+)?/g, '').replace(/\s+/g, ' ').trim();
}

/** `sha256(ruleCode + "\n" + identidades ordenadas y unidas con "\n")` (CONTRACT.md, «Huella»). */
export function pcbQaFindingFingerprint(ruleCode: string, items: readonly FingerprintItem[]): string {
  const ids = items.map(itemIdentity).sort();
  return sha256(ruleCode + '\n' + ids.join('\n'));
}
