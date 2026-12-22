import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { anonymizeText, createAliasRegistry, restoreText, type AliasRegistry } from "../engine/anonymize";
import type { SensitiveEntity } from "../engine/detect";
import { followAliases, loadAliases, saveAliases } from "./aliasStore";

type Listener = (changes: Record<string, { newValue?: unknown }>, area: string) => void;

const person = (value: string): SensitiveEntity[] => [{ type: "PERSON", value, start: 0, end: value.length }];

describe("alias partagés entre onglets", () => {
  beforeEach(() => {
    const data: Record<string, unknown> = {};
    const listeners: Listener[] = [];
    vi.stubGlobal("chrome", {
      storage: {
        session: {
          get: async (key: string) => ({ [key]: data[key] }),
          set: async (values: Record<string, unknown>) => {
            Object.assign(data, structuredClone(values));
            const changes = Object.fromEntries(Object.entries(values).map(([key, newValue]) => [key, { newValue }]));
            for (const listener of listeners) listener(structuredClone(changes), "session");
          },
        },
        onChanged: { addListener: (listener: Listener) => listeners.push(listener) },
      },
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  function openTab(): AliasRegistry {
    const registry = createAliasRegistry();
    followAliases("chat.test", registry, () => {});
    return registry;
  }

  it("deux onglets ne donnent pas le même marqueur à deux personnes", async () => {
    const [first, second] = [openTab(), openTab()];
    expect(anonymizeText("Alice Petit", person("Alice Petit"), first).text).toBe("[PERSONNE_1]");
    await saveAliases("chat.test", first);
    expect(anonymizeText("Bruno Roux", person("Bruno Roux"), second).text).toBe("[PERSONNE_2]");
    await saveAliases("chat.test", second);

    const reloaded = await loadAliases("chat.test");
    expect(restoreText("[PERSONNE_1] et [PERSONNE_2]", reloaded).text).toBe("Alice Petit et Bruno Roux");
  });

  it("effacer les correspondances dans un onglet les efface partout", async () => {
    const [first, second] = [openTab(), openTab()];
    anonymizeText("Alice Petit", person("Alice Petit"), first);
    await saveAliases("chat.test", first);
    expect(second.size).toBe(1);
    first.clear();
    await saveAliases("chat.test", first);
    expect(second.size).toBe(0);
  });
});
