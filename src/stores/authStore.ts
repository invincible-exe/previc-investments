import { create } from "zustand";
import {
  supabase,
  checkClientRateLimit,
  sanitizeInput,
  isValidEmail,
} from "@/lib/supabase";
import type { UserProfile } from "@/types/database";
import type { Session } from "@supabase/supabase-js";

interface AuthState {
  session: Session | null;
  profile: UserProfile | null;
  loading: boolean;
  initialized: boolean;

  initialize: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<{ error?: string }>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  session: null,
  profile: null,
  loading: false,
  initialized: false,

  initialize: async () => {
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      set({ session });

      if (session?.user) {
        await get().refreshProfile();

        // Auto-create profile if missing (handles orphaned auth users)
        const { profile } = get();
        if (!profile) {
          const user = session.user;
          const fullName = user.user_metadata?.full_name || user.email?.split('@')[0] || 'User';
          const role = user.user_metadata?.role || 'seller';
          
          const { error: upsertError } = await supabase.from('users').upsert({
            id: user.id,
            full_name: fullName,
            role: role,
          }, { onConflict: 'id' });
          if (upsertError) {
            console.error('Auto-create profile failed:', upsertError.message, upsertError.details);
          } else {
            console.log('Auto-created profile: success');
          }

          await get().refreshProfile();
        }
      }
    } catch (error) {
      console.error("Auth initialization error:", error);
    } finally {
      set({ initialized: true, loading: false });
    }

    // Listen for auth changes
    supabase.auth.onAuthStateChange(async (_event, session) => {
      set({ session });
      if (session?.user) {
        await get().refreshProfile();

        // Auto-create profile if missing (for OAuth sign-ins or orphaned users)
        const { profile } = get();
        if (!profile) {
          const user = session.user;
          const fullName = user.user_metadata?.full_name || user.email?.split('@')[0] || 'User';
          const role = user.user_metadata?.role || 'seller';
          
          const { error: upsertError } = await supabase.from('users').upsert({
            id: user.id,
            full_name: fullName,
            role: role,
          }, { onConflict: 'id' });

          if (upsertError) {
            console.error('onAuthStateChange profile creation failed:', upsertError.message);
          }

          await get().refreshProfile();
        }
      } else {
        set({ profile: null });
      }
    });
  },

  signIn: async (email, password) => {
    // CLIENT-SIDE RATE LIMITING (Defense in Depth)
    if (!checkClientRateLimit("login", 5, 60000)) {
      return { error: "Too many login attempts. Please try again in 1 minute." };
    }

    // INPUT VALIDATION (CIA: Integrity)
    const sanitizedEmail = sanitizeInput(email).toLowerCase();

    if (!isValidEmail(sanitizedEmail)) {
      return { error: "Please enter a valid email address" };
    }

    if (!password || password.length < 1) {
      return { error: "Password is required" };
    }

    set({ loading: true });
    try {
      // SECURITY: Do NOT sanitize password - it would strip valid characters
      const { data, error } = await supabase.auth.signInWithPassword({
        email: sanitizedEmail,
        password: password,
      });

      if (error) {
        // SECURITY: Don't reveal if email exists (CIA: Confidentiality)
        if (error.message.includes("Invalid login credentials")) {
          return { error: "Invalid email or password" };
        }
        if (error.message.includes("Email not confirmed")) {
          return { error: "Please confirm your email before signing in. Check your inbox for the verification link." };
        }
        return { error: error.message };
      }

      set({ session: data.session });
      await get().refreshProfile();

      // If profile doesn't exist in users table, create it with retries
      const { profile } = get();
      if (!profile && data.session?.user) {
        const user = data.session.user;
        const fullName = user.user_metadata?.full_name || user.email?.split('@')[0] || 'User';
        const role = user.user_metadata?.role || 'seller';
        
        // Try upsert with retries (session may need a moment to propagate)
        let profileCreated = false;
        for (let attempt = 0; attempt < 3; attempt++) {
          const { error: upsertError } = await supabase.from('users').upsert({
            id: user.id,
            full_name: fullName,
            role: role,
          }, { onConflict: 'id' });

          if (upsertError) {
            console.error(`Profile creation attempt ${attempt + 1} failed:`, upsertError.message);
            // Wait before retrying (session might not be fully propagated)
            if (attempt < 2) await new Promise(r => setTimeout(r, 500));
          } else {
            profileCreated = true;
            break;
          }
        }

        if (profileCreated) {
          await get().refreshProfile();
        } else {
          console.error('Failed to create profile after 3 attempts');
          return { error: 'Failed to create user profile. Please try again.' };
        }
      }

      // Final check: make sure we have a profile
      if (!get().profile) {
        return { error: 'Login succeeded but profile could not be loaded. Please try again.' };
      }

      return {};
    } catch (error) {
      console.error('SignIn error:', error);
      return { error: "An unexpected error occurred" };
    } finally {
      set({ loading: false });
    }
  },

  signOut: async () => {
    try {
      await supabase.auth.signOut();
      set({ session: null, profile: null });
    } catch (error) {
      console.error("Sign out failed:", error);
      // Even if sign out fails, clear local state
      set({ session: null, profile: null });
    }
  },

  refreshProfile: async () => {
    const { session } = get();
    if (!session?.user) {
      console.warn('refreshProfile: no session user');
      return;
    }

    const { data, error } = await supabase
      .from("users")
      .select("*")
      .eq("id", session.user.id)
      .single();

    if (error) {
      console.error('Profile fetch error:', error.code, error.message, error.details);
      return;
    }

    if (!data) {
      console.warn('Profile fetch returned null data');
      return;
    }

    set({ profile: data as UserProfile });
  },
}));
