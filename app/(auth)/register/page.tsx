import type { Metadata } from "next";
import { RegisterForm } from "@/components/auth/register-form";

export const metadata: Metadata = {
  title: "Citizen Registration",
  description: "Create a citizen account on GajaSentinel.",
};

export default function RegisterPage() {
  return <RegisterForm />;
}
