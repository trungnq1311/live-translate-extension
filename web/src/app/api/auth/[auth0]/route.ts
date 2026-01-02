// Auth0 v4 SDK - API route handler
import { Auth0Client } from "@auth0/nextjs-auth0/server";

const auth0 = new Auth0Client();

export const GET = auth0.handleAuth();
export const POST = auth0.handleAuth();
