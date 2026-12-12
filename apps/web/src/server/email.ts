import "server-only";
import { DISCORD_URL } from "@/lib/links";

/**
 * Outbound email through Resend's HTTP API (https://resend.com/docs/api-reference/emails).
 *
 * Optional, so self-hosting stays one container plus Postgres: with RESEND_API_KEY unset,
 * email verification is off, password reset is unavailable, and messages are written to the
 * server log instead of sent.
 */

const apiKey = process.env.RESEND_API_KEY;
const from = process.env.EMAIL_FROM;
/** Where to send a notice each time an account is created. Unset: no notice. */
const signupAlertTo = process.env.SIGNUP_ALERT_EMAIL?.trim();

if (apiKey && !from) {
  throw new Error('RESEND_API_KEY is set but EMAIL_FROM is not (e.g. "1stPlate <no-reply@example.com>")');
}

/** True when the instance can send email: verification is required and password reset works. */
export const emailEnabled = Boolean(apiKey);

type Message = { to: string; subject: string; text: string; html: string };

async function send(message: Message) {
  if (!apiKey) {
    console.info(`[email] not sent (RESEND_API_KEY unset): "${message.subject}" to ${message.to}\n${message.text}`);
    return;
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
    body: JSON.stringify({ from, ...message }),
  });
  if (!res.ok) throw new Error(`Resend ${res.status}: ${await res.text()}`);
}

/**
 * Send without making the caller wait. Auth endpoints answer the same whether or not an account
 * exists, so their timing shouldn't depend on the mail provider either. Failures are logged.
 */
function dispatch(message: Message) {
  send(message).catch((err) => console.error(`[email] "${message.subject}" to ${message.to} failed:`, err));
}

const escape = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/**
 * The account name as it may appear in an email. Whoever signs up chooses the
 * name, and the email goes to an address they also chose, so a name is a way
 * to put their words in our message to somebody else. Only letters, spaces,
 * apostrophes and hyphens survive (no links, numbers or punctuation), and it
 * is kept short.
 */
export function displayName(name: string) {
  const clean = name
    .normalize("NFKC")
    .replace(/[^\p{L}\p{M}' -]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 40)
    .trim();
  return clean || "there";
}

/** Plain, bare-metal layout: one column, one accent button, readable without images. */
function render({ heading, lines, action, aside, footer }: {
  heading: string;
  lines: string[];
  action?: { label: string; url: string };
  /** A second, quieter link under the main action: a sentence, then the link. */
  aside?: { text: string; label: string; url: string };
  footer: string;
}): Pick<Message, "text" | "html"> {
  const text = [
    heading,
    "",
    ...lines,
    ...(action ? ["", `${action.label}: ${action.url}`] : []),
    ...(aside ? ["", `${aside.text} ${aside.label}: ${aside.url}`] : []),
    "",
    footer,
  ].join("\n");
  const html = `<!doctype html>
<html><body style="margin:0;padding:32px 16px;background:#e8e8e7;font-family:Geist,system-ui,-apple-system,'Segoe UI',sans-serif;color:#161616">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#f4f4f3;border:1px solid #d0d0ce;border-radius:12px">
      <tr><td style="padding:28px 28px 8px">
        <p style="margin:0 0 20px;font-family:'Geist Mono',ui-monospace,monospace;font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:#5e5e5e">1stPlate</p>
        <h1 style="margin:0 0 16px;font-size:22px;line-height:1.2;letter-spacing:-.02em">${escape(heading)}</h1>
        ${lines.map((l) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.5;color:#3a3a3a">${escape(l)}</p>`).join("")}
        ${action ? `<p style="margin:22px 0 8px"><a href="${escape(action.url)}" style="display:inline-block;background:#b4501b;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:11px 18px;border-radius:8px">${escape(action.label)}</a></p>
        <p style="margin:12px 0 0;font-size:13px;line-height:1.5;color:#5e5e5e;word-break:break-all">Or paste this link into your browser:<br>${escape(action.url)}</p>` : ""}
        ${aside ? `<p style="margin:22px 0 0;padding-top:18px;border-top:1px solid #d0d0ce;font-size:14px;line-height:1.5;color:#3a3a3a">${escape(aside.text)} <a href="${escape(aside.url)}" style="color:#b4501b;font-weight:600">${escape(aside.label)}</a></p>` : ""}
      </td></tr>
      <tr><td style="padding:20px 28px 28px;font-size:13px;line-height:1.5;color:#5e5e5e">${escape(footer)}</td></tr>
    </table>
  </td></tr></table>
</body></html>`;
  return { text, html };
}

export function sendVerificationEmail(to: string, name: string, url: string) {
  dispatch({
    to,
    subject: "Confirm your email for 1stPlate",
    ...render({
      heading: "Confirm your email",
      lines: [`Hi ${displayName(name)}, tap the button below to confirm this is your email address and finish setting up your 1stPlate account.`],
      action: { label: "Confirm email", url },
      aside: {
        text: "Questions or ideas? The 1stPlate community is on Discord: get help, suggest features and talk training with other people using it.",
        label: "Join the Discord",
        url: DISCORD_URL,
      },
      footer: "The link works for one hour. If you didn't create a 1stPlate account, you can ignore this email.",
    }),
  });
}

export function sendPasswordResetEmail(to: string, name: string, url: string) {
  dispatch({
    to,
    subject: "Reset your 1stPlate password",
    ...render({
      heading: "Reset your password",
      lines: [`Hi ${displayName(name)}, someone asked to reset the password for your 1stPlate account. Choose a new one with the button below.`],
      action: { label: "Choose a new password", url },
      footer: "The link works for one hour. If you didn't ask for this, ignore this email: your password stays the same.",
    }),
  });
}

export function sendPasswordChangedEmail(to: string, name: string, signInUrl: string) {
  dispatch({
    to,
    subject: "Your 1stPlate password was changed",
    ...render({
      heading: "Your password was changed",
      lines: [
        `Hi ${displayName(name)}, the password for your 1stPlate account was just changed and you've been signed out on your other devices.`,
        "Your access tokens and connected apps were removed too. Make new ones under Profile → Connections.",
        "If this was you, there's nothing else to do.",
      ],
      action: { label: "Sign in", url: signInUrl },
      footer: "If you didn't change it, reset your password straight away from the sign-in page and reply to let us know.",
    }),
  });
}

export function sendExistingAccountEmail(to: string, name: string, signInUrl: string) {
  dispatch({
    to,
    subject: "You already have a 1stPlate account",
    ...render({
      heading: "You already have an account",
      lines: [
        `Hi ${displayName(name)}, someone tried to create a 1stPlate account with this email address. There's already one here, so nothing was changed.`,
        "If it was you, sign in instead. Forgot your password? Use the link on the sign-in page.",
      ],
      action: { label: "Sign in", url: signInUrl },
      footer: "If it wasn't you, you can ignore this email.",
    }),
  });
}

/** After a user deletes their account. `purgeDate` is already formatted for them, e.g. "28 December 2026". */
export function sendAccountDeletionEmail(to: string, name: string, purgeDate: string, signInUrl: string) {
  dispatch({
    to,
    subject: "Your 1stPlate account is closed",
    ...render({
      heading: "Your account is closed",
      lines: [
        `Hi ${displayName(name)}, your 1stPlate account was closed at your request and you've been signed out everywhere.`,
        `Everything in it (workouts, templates, routines, measurements, goals and settings) will be permanently deleted on ${purgeDate}.`,
        "Changed your mind? Sign in before then and choose Restore to get it all back.",
      ],
      action: { label: "Sign in", url: signInUrl },
      footer: "If you didn't ask for this, sign in and restore your account straight away, then change your password.",
    }),
  });
}

/** Tell the instance owner (SIGNUP_ALERT_EMAIL) that someone signed up. Does nothing when it is unset. */
export function sendSignupAlert(name: string, email: string, adminUrl: string) {
  if (!signupAlertTo) return;
  dispatch({
    to: signupAlertTo,
    subject: `New 1stPlate sign-up: ${name}`,
    ...render({
      heading: "New sign-up",
      lines: [`${name} just created an account.`, `Name: ${name}`, `Email: ${email}`],
      action: { label: "See all accounts", url: adminUrl },
      footer: "Sent because SIGNUP_ALERT_EMAIL is set on this instance.",
    }),
  });
}
