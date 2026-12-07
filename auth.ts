import NextAuth from "next-auth";
import type { NextAuthConfig } from "next-auth";
import Google from "next-auth/providers/google";
import { createServerClient } from "@/lib/supabase/server";
import { refreshMemberClaims, type MemberLookup } from "@/lib/auth/member-claims";

declare module "next-auth" {
  interface Session {
    user: {
      email: string;
      name?: string | null;
      image?: string | null;
      role: string;
      cohort: string;
      memberId: string;
    };
  }
}

const lookupMember: MemberLookup = async (email) => {
  const supabase = createServerClient();
  const { data, error } = await supabase
    .from("members")
    .select("id, role, cohort")
    .eq("email", email)
    .maybeSingle();
  if (error) return { row: null, failed: true };
  return { row: data ?? null, failed: false };
};

export const { auth, handlers, signIn, signOut } = NextAuth({
  providers: [Google],
  pages: {
    signIn: "/portal/sign-in",
    error: "/portal/sign-in",
  },
  callbacks: {
    async signIn({ profile }) {
      const email = profile?.email?.toLowerCase();
      if (!email) return false;

      const supabase = createServerClient();
      const { data, error } = await supabase
        .from("members")
        .select("id")
        .eq("email", email)
        .single();

      if (error || !data) return false;
      return true;
    },
    async jwt({ token, trigger }) {
      // Re-reads the member row at sign-in and then at most every
      // ROLE_REFRESH_MS (5 minutes), so role changes and removals apply without
      // signing out. Returning null ends the session. See lib/auth/member-claims.ts.
      return refreshMemberClaims(token, { trigger, lookup: lookupMember });
    },
    async session({ session, token }) {
      session.user.email = session.user.email.toLowerCase();
      if (typeof token.memberId === "string") {
        session.user.memberId = token.memberId;
      }
      if (typeof token.role === "string") {
        session.user.role = token.role;
      }
      if (typeof token.cohort === "string") {
        session.user.cohort = token.cohort;
      }
      return session;
    },
  },
} satisfies NextAuthConfig);
