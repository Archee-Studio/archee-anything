"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { CATALOG_PARTS } from "@/lib/catalog";
import { listAllCommonsRepos, type AnythingRepositoryCard } from "@/lib/commons-api";
import { getApiBase } from "@/lib/env";
import { buildLiveExploreEntries, type ExploreEntry } from "@/lib/explore";
import type { CatalogPart } from "@/types";

export interface RegistryContextValue {
  apiBase: string;
  status: "loading" | "ready" | "error";
  error: string;
  cards: readonly AnythingRepositoryCard[];
  parts: readonly CatalogPart[];
  entries: readonly ExploreEntry[];
  sourceLabel: "live" | "fallback";
  retry: () => void;
}

const RegistryContext = createContext<RegistryContextValue | undefined>(undefined);

export function RegistryProvider({ children }: { children: ReactNode }) {
  const apiBase = useMemo(() => getApiBase(), []);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("");
  const [cards, setCards] = useState<readonly AnythingRepositoryCard[]>([]);
  const [parts, setParts] = useState<readonly CatalogPart[]>(CATALOG_PARTS);
  const [sourceLabel, setSourceLabel] = useState<"live" | "fallback">("fallback");
  const requestSeqRef = useRef(0);

  const load = useCallback(() => {
    const seq = (requestSeqRef.current += 1);
    setStatus("loading");
    setError("");
    void listAllCommonsRepos({ apiBase, fallbackParts: [] }).then((result) => {
      if (seq !== requestSeqRef.current) return;
      if (result.source !== "live") {
        setStatus("error");
        setError(result.error?.message ?? "Could not load repositories.");
        return;
      }
      setCards(result.cards);
      setParts(result.parts.length > 0 ? result.parts : CATALOG_PARTS);
      setSourceLabel("live");
      setStatus("ready");
    });
  }, [apiBase]);

  useEffect(() => {
    load();
    return () => {
      requestSeqRef.current += 1;
    };
  }, [load]);

  const entries = useMemo(() => buildLiveExploreEntries(cards), [cards]);

  const value = useMemo<RegistryContextValue>(
    () => ({
      apiBase,
      status,
      error,
      cards,
      parts,
      entries,
      sourceLabel,
      retry: load,
    }),
    [apiBase, status, error, cards, parts, entries, sourceLabel, load],
  );

  return <RegistryContext.Provider value={value}>{children}</RegistryContext.Provider>;
}

export function useRegistryOptional(): RegistryContextValue | null {
  return useContext(RegistryContext) ?? null;
}

export function useRegistry(): RegistryContextValue {
  const context = useContext(RegistryContext);
  if (!context) {
    throw new Error("useRegistry must be used within RegistryProvider");
  }
  return context;
}
