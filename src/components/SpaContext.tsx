"use client";

import { createContext, useContext } from "react";

interface SpaContextValue {
  activePath: string;
  navigate: (href: string) => void;
  setSearch?: (q: string) => void;
  search?: string;
}

export const SpaContext = createContext<SpaContextValue | null>(null);

export function useSpa(): SpaContextValue | null {
  return useContext(SpaContext);
}
