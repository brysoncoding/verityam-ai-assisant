import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { after } from "next/server";
import { createTransport } from "nodemailer";
import { Pool } from "pg";

const { DATABASE_URL, BETTER_AUTH_SECRET, BETTER_AUTH_URL, SMTP_URL, SMTP_FROM,
  ECHO_SIGN_IN_GOOGLE_CLIENT_ID, ECHO_SIGN_IN_GOOGLE_CLIENT_SECRET, ECHO_AUTH_CLIENT_IP_HEADER } = process.env;

const mail = SMTP_URL && SMTP_FROM && SMTP_FROM.trim()
  ? createTransport(SMTP_URL, { disableFileAccess: true, disableUrlAccess: true })
  : null;

async function sendAccountEmail(to: string, subject: string, url: string) {
  if (!mail) return;
  try {
    await mail.sendMail({ from: SMTP_FROM, to, subject, text: `${subject}: ${url}` });
  } catch {
    console.error("Echo account email delivery failed");
  }
}

export const database = DATABASE_URL && BETTER_AUTH_SECRET && BETTER_AUTH_URL
  ? new Pool({ connectionString: DATABASE_URL, max: 5, connectionTimeoutMillis: 5000 })
  : null;

export const auth = database && BETTER_AUTH_SECRET && BETTER_AUTH_URL
  ? betterAuth({
      appName: "Echo Assistant",
      baseURL: BETTER_AUTH_URL,
      secret: BETTER_AUTH_SECRET,
      database,
      advanced: {
        ipAddress: { ipAddressHeaders: ECHO_AUTH_CLIENT_IP_HEADER ? [ECHO_AUTH_CLIENT_IP_HEADER] : [] },
        backgroundTasks: { handler: (promise) => after(() => promise) },
      },
      rateLimit: {
        enabled: true,
        storage: "database",
        customRules: {
          "/request-password-reset": { window: 60, max: 3 },
          "/delete-user": { window: 60, max: 3 },
        },
      },
      emailAndPassword: {
        enabled: Boolean(mail),
        minPasswordLength: 15,
        requireEmailVerification: true,
        revokeSessionsOnPasswordReset: true,
        sendResetPassword: mail
          ? ({ user, url }) => sendAccountEmail(user.email, "Reset your Echo password", url)
          : undefined,
      },
      emailVerification: {
        sendOnSignUp: true,
        sendVerificationEmail: mail
          ? ({ user, url }) => sendAccountEmail(user.email, "Verify your Echo email address", url)
          : undefined,
      },
      hooks: {
        before: createAuthMiddleware(async ({ path, body }) => {
          if (path === "/sign-in/social" && (body?.scopes?.length || body?.idToken || body?.additionalParams)) {
            throw new APIError("BAD_REQUEST", { message: "Use Echo's configured Google sign-in flow." });
          }
        }),
      },
      socialProviders: ECHO_SIGN_IN_GOOGLE_CLIENT_ID && ECHO_SIGN_IN_GOOGLE_CLIENT_SECRET
        ? {
            google: {
              clientId: ECHO_SIGN_IN_GOOGLE_CLIENT_ID,
              clientSecret: ECHO_SIGN_IN_GOOGLE_CLIENT_SECRET,
              includeGrantedScopes: false,
              requireEmailVerification: true,
            },
          }
        : {},
      disabledPaths: ["/get-access-token", "/refresh-token", "/delete-user/callback"],
      account: { accountLinking: { enabled: false }, encryptOAuthTokens: true },
      user: {
        deleteUser: {
          enabled: Boolean(mail),
          sendDeleteAccountVerification: mail
            ? ({ user, url, token }) => {
                const confirmation = new URL("/account", url);
                confirmation.searchParams.set("view", "delete");
                confirmation.searchParams.set("token", token);
                return sendAccountEmail(user.email, "Confirm deletion of your Echo account", confirmation.toString());
              }
            : undefined,
        },
      },
    })
  : null;
