import type { NextAuthConfig } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import GitHub from "next-auth/providers/github";
import Google from "next-auth/providers/google";
import bcrypt from "bcryptjs";

const SALT_ROUNDS = 12;

export const authConfig: NextAuthConfig = {
  providers: [
    GitHub({
      clientId: process.env.GITHUB_CLIENT_ID ?? "",
      clientSecret: process.env.GITHUB_CLIENT_SECRET ?? "",
    }),
    Google({
      clientId: process.env.GOOGLE_CLIENT_ID ?? "",
      clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? "",
    }),
    Credentials({
      name: "credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        const email = (credentials.email as string)?.toLowerCase().trim();
        const password = credentials.password as string;
        if (!email || !password) return null;

        const { db } = await import("@alphatv/db");
        let user = await db.user.findUnique({ where: { email } });

        if (user) {
          // Existing user: verify password
          if (!user.hashedPassword) {
            // OAuth-only user — no password set
            return null;
          }
          const valid = await bcrypt.compare(password, user.hashedPassword);
          if (!valid) return null;
        } else {
          // New user: auto-register with hashed password
          const hashedPassword = await bcrypt.hash(password, SALT_ROUNDS);
          user = await db.user.create({
            data: { email, hashedPassword },
          });
        }

        return { id: user.id, email: user.email, name: user.name };
      },
    }),
  ],
  pages: {
    signIn: "/login",
  },
  callbacks: {
    async session({ session, token }) {
      if (token.sub && session.user) {
        session.user.id = token.sub;
      }
      return session;
    },
  },
};
