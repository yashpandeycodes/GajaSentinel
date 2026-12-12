"use client";

import { useContext } from "react";
import {
  CitizenContext,
  type CitizenContextValue,
} from "@/providers/citizen-provider";

export function useCitizen(): CitizenContextValue {
  const context = useContext(CitizenContext);
  if (!context) {
    throw new Error("useCitizen must be used within a CitizenProvider");
  }
  return context;
}
