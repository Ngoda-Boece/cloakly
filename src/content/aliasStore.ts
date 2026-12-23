import { createAliasRegistry, serializeRegistry, type AliasEntry, type AliasRegistry } from "../engine/anonymize";

// storage.session : en mémoire, effacé à la fermeture du navigateur.
const keyFor = (host: string) => `aliases:${host}`;

export async function loadAliases(host: string): Promise<AliasRegistry> {
  try {
    const stored = (await chrome.storage.session.get(keyFor(host)))[keyFor(host)];
    return createAliasRegistry(Array.isArray(stored) ? (stored as [string, AliasEntry][]) : []);
  } catch {
    return createAliasRegistry();
  }
}

/**
 * Suit les alias attribués par les autres onglets du même site. Sans cela, deux
 * onglets donnaient chacun `[PERSONNE_1]` à une personne différente et le dernier
 * enregistré effaçait l'autre : la restauration affichait la mauvaise valeur.
 */
export function followAliases(host: string, registry: AliasRegistry, onChange: () => void): void {
  chrome.storage.onChanged.addListener((changes, areaName) => {
    const change = areaName === "session" ? changes[keyFor(host)] : undefined;
    if (!change) return;
    const entries = Array.isArray(change.newValue) ? (change.newValue as [string, AliasEntry][]) : [];
    // « Effacer les correspondances » dans un onglet vaut pour tous.
    if (entries.length === 0) registry.clear();
    for (const [key, entry] of entries) if (!registry.has(key)) registry.set(key, entry);
    onChange();
  });
}

export async function saveAliases(host: string, registry: AliasRegistry): Promise<void> {
  try {
    await chrome.storage.session.set({ [keyFor(host)]: serializeRegistry(registry) });
  } catch {
    // Persistance de confort : la pseudonymisation reste cohérente dans l'onglet.
  }
}
