import nodemailer from "nodemailer";

const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS, // Gmail app password, not your login password
  },
});

type SendEmailOptions = {
  to: string | string[];
  subject: string;
  html: string;
  /** Plain-text alternative, for clients that don't render HTML. */
  text?: string;
  /** Where replies go, e.g. the person who filled in a form. */
  replyTo?: string;
};

export async function sendEmail({ to, subject, html, text, replyTo }: SendEmailOptions) {
  const result = await transporter.sendMail({
    from: `CUBE Consulting <${process.env.EMAIL_USER}>`,
    to: Array.isArray(to) ? to.join(", ") : to,
    subject,
    html,
    ...(text ? { text } : {}),
    ...(replyTo ? { replyTo } : {}),
  });
  return result;
}
