"use client";

import { useContext } from "react";
import { OperationsContext } from "@/providers/operations-provider";

export function useOperations() {
  const ctx = useContext(OperationsContext);
  if (!ctx) {
    throw new Error("useOperations must be used within an OperationsProvider");
  }
  return ctx;
}
