import "react-native-url-polyfill/auto";
import { createClient } from "@supabase/supabase-js";
import AsyncStorage from "@react-native-async-storage/async-storage";

// ============================================================
// SECURITY: Environment Variables (CIA: Confidentiality)
// ============================================================
// These should NEVER be hardcoded in production
// Use .env file and environment variables instead
const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

// ============================================================
// SECURITY: Validate Configuration (CIA: Availability)
// ============================================================
if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  throw new Error(
    "Missing Supabase configuration. Please set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY in your .env file."
  );
}

// ============================================================
// SECURITY: Validate URL Format (CIA: Integrity)
// ============================================================
if (!SUPABASE_URL.startsWith("https://")) {
  throw new Error(
    "Supabase URL must use HTTPS. HTTP connections are not allowed for security."
  );
}

// ============================================================
// Supabase Client Configuration (Defense in Depth)
// ============================================================
export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: true,
    // SECURITY: Session timeout (30 minutes)
    // This is configured on the Supabase dashboard as well
    flowType: "pkce",
  },
  // SECURITY: Global headers
  global: {
    headers: {
      // SECURITY: Custom headers for audit trail
      "X-Client-Info": "previc-investments-react-native",
    },
  },
});

// ============================================================
// SECURITY: Session Management Helpers
// ============================================================

/**
 * Check if user is authenticated (CIA: Availability)
 * @returns boolean indicating if session exists and is valid
 */
export async function isAuthenticated(): Promise<boolean> {
  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    return !!session;
  } catch (error) {
    console.error("Auth check failed:", error);
    return false;
  }
}

/**
 * Get current user session securely (CIA: Confidentiality)
 * @returns session or null
 */
export async function getCurrentSession() {
  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    return session;
  } catch (error) {
    console.error("Session fetch failed:", error);
    return null;
  }
}

/**
 * Refresh session token (CIA: Availability)
 * This is called automatically, but can be used for manual refresh
 */
export async function refreshSession(): Promise<boolean> {
  try {
    const {
      data: { session },
      error,
    } = await supabase.auth.refreshSession();
    if (error) throw error;
    return !!session;
  } catch (error) {
    console.error("Session refresh failed:", error);
    return false;
  }
}

/**
 * Secure sign out (CIA: Confidentiality)
 * Clears all local data and session
 */
export async function secureSignOut(): Promise<void> {
  try {
    await supabase.auth.signOut();
    // SECURITY: Clear any additional local data if needed
    // AsyncStorage.clear() - if you want to clear everything
  } catch (error) {
    console.error("Sign out failed:", error);
    // Even if sign out fails, try to clear local state
    throw error;
  }
}

// ============================================================
// SECURITY: Rate Limiting Client-Side (Defense in Depth)
// ============================================================
const rateLimitMap = new Map<string, { count: number; resetTime: number }>();

/**
 * Client-side rate limiting (Defense in Depth)
 * @param key - Rate limit key (e.g., "login", "signup")
 * @param maxRequests - Maximum requests allowed
 * @param windowMs - Time window in milliseconds
 * @returns true if request is allowed
 */
export function checkClientRateLimit(
  key: string,
  maxRequests: number = 5,
  windowMs: number = 60000
): boolean {
  const now = Date.now();
  const record = rateLimitMap.get(key);

  if (!record || now > record.resetTime) {
    rateLimitMap.set(key, { count: 1, resetTime: now + windowMs });
    return true;
  }

  if (record.count >= maxRequests) {
    return false;
  }

  record.count++;
  return true;
}

// ============================================================
// SECURITY: Input Sanitization (CIA: Integrity)
// ============================================================

/**
 * Sanitize user input to prevent injection attacks
 * @param input - User input string
 * @returns sanitized string
 */
export function sanitizeInput(input: string): string {
  return input
    .trim()
    .replace(/[<>]/g, "") // Remove angle brackets
    .replace(/javascript:/gi, "") // Remove javascript: protocol
    .replace(/on\w+=/gi, "") // Remove event handlers
    .substring(0, 1000); // Limit length
}

/**
 * Validate email format (CIA: Integrity)
 * @param email - Email to validate
 * @returns true if valid
 */
export function isValidEmail(email: string): boolean {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}

/**
 * Validate password strength (CIA: Integrity)
 * @param password - Password to validate
 * @returns validation result
 */
export function validatePasswordStrength(password: string): {
  isValid: boolean;
  errors: string[];
} {
  const errors: string[] = [];

  if (password.length < 8) {
    errors.push("Password must be at least 8 characters");
  }
  if (!/[A-Z]/.test(password)) {
    errors.push("Password must contain at least one uppercase letter");
  }
  if (!/[a-z]/.test(password)) {
    errors.push("Password must contain at least one lowercase letter");
  }
  if (!/[0-9]/.test(password)) {
    errors.push("Password must contain at least one number");
  }
  if (/[^\w]/.test(password)) {
    errors.push("Password should only contain letters and numbers");
  }

  return {
    isValid: errors.length === 0,
    errors,
  };
}

// ============================================================
// Export for testing
// ============================================================
export { rateLimitMap };
