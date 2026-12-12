import type { LoginCredentials, RegistrationData } from "@/types";

export interface ValidationOutcome {
  valid: boolean;
  fieldErrors: Record<string, string>;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_PATTERN = /^[+\d][\d\s-]{6,18}$/;

export function validateLoginCredentials(
  credentials: LoginCredentials,
): ValidationOutcome {
  const fieldErrors: Record<string, string> = {};
  const email = credentials.email.trim();
  const password = credentials.password;

  if (!email) {
    fieldErrors.email = "Enter your email address.";
  } else if (!EMAIL_PATTERN.test(email)) {
    fieldErrors.email = "Enter a valid email address.";
  }

  if (!password) {
    fieldErrors.password = "Enter your password.";
  } else if (password.length < 6) {
    fieldErrors.password = "Password must be at least 6 characters.";
  }

  return {
    valid: Object.keys(fieldErrors).length === 0,
    fieldErrors,
  };
}

export function validateCitizenRegistration(
  data: RegistrationData,
): ValidationOutcome {
  const fieldErrors: Record<string, string> = {};

  const fullName = data.fullName.trim();
  const email = data.email.trim();
  const phone = data.phone?.trim() ?? "";
  const district = data.district?.trim() ?? "";
  const password = data.password;
  const confirmPassword = data.confirmPassword;

  if (!fullName) {
    fieldErrors.fullName = "Enter your full name.";
  } else if (fullName.length < 2) {
    fieldErrors.fullName = "Full name must be at least 2 characters.";
  }

  if (!email) {
    fieldErrors.email = "Enter an email address.";
  } else if (!EMAIL_PATTERN.test(email)) {
    fieldErrors.email = "Enter a valid email address.";
  }

  if (phone && !PHONE_PATTERN.test(phone)) {
    fieldErrors.phone = "Enter a valid phone number or leave it blank.";
  }

  if (district && district.length < 2) {
    fieldErrors.district = "Enter a valid district or locality name.";
  }

  if (!password) {
    fieldErrors.password = "Create a password.";
  } else if (password.length < 8) {
    fieldErrors.password = "Password must be at least 8 characters.";
  }

  if (!confirmPassword) {
    fieldErrors.confirmPassword = "Confirm your password.";
  } else if (confirmPassword !== password) {
    fieldErrors.confirmPassword = "Passwords do not match.";
  }

  return {
    valid: Object.keys(fieldErrors).length === 0,
    fieldErrors,
  };
}
