"use client";

import { useContext } from "react";
import { LocaleContext, type LocaleContextValue } from "@/providers/locale-provider";

export function useLocale(): LocaleContextValue {
  const context = useContext(LocaleContext);
  if (!context) {
    throw new Error("useLocale must be used within a LocaleProvider");
  }
  return context;
}
