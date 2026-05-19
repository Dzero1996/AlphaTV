import NextAuth from "next-auth";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { db } from "@alphatv/db";
import { authConfig } from "./config";

const result = NextAuth({
  adapter: PrismaAdapter(db),
  session: { strategy: "jwt" },
  secret: process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET,
  ...authConfig,
});

export const { handlers, auth, signIn, signOut } = result;
export const { GET, POST } = result.handlers;

export { authConfig };
