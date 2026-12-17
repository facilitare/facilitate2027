/**
 * lib/applicant-email.ts — personalised email draft to an applicant.
 * Pure function, template-based (no external service): applicant data never leaves the app.
 * Wording supplied by the Session Selection Team (Dec 2026): Accept / Decline / On hold.
 * Uses the aggregated feedback but never assessor names or private notes.
 */
import type { AggregatedFeedback } from "@/lib/feedback";

export type EmailKind = "accept" | "decline" | "on_hold";

export const ON_HOLD_FORM_URL = "https://docs.google.com/forms/d/e/1FAIpQLScv9efD6NPS-GFKuNtPIApC2T8GSq7a-mmLsr8JOOSwZ4Lo5A/viewform";

export type ApplicantEmailInput = {
  kind: EmailKind;
  refCode: string;
  fullName: string | null;
  sessionTitle: string | null;
  feedback: Pick<AggregatedFeedback, "liked" | "improve">;
};

export type ApplicantEmail = { subject: string; body: string };

/** Email for the latest panel decision; null when there is none to send yet (the lead then picks one). */
export function emailKindFor(latestDecision: string | null): EmailKind | null {
  if (latestDecision === "accept") return "accept";
  if (latestDecision === "decline") return "decline";
  if (latestDecision === "defer") return "on_hold";
  return null;
}

export function firstName(fullName: string | null): string | null {
  const f = (fullName ?? "").trim().split(/\s+/)[0];
  return f ? f : null;
}

export function buildApplicantEmail(input: ApplicantEmailInput): ApplicantEmail {
  const name = firstName(input.fullName);
  const title = (input.sessionTitle ?? "").trim();
  const session = title ? `your session proposal "${title}"` : "your session proposal";
  const subjectBase = title ? `"${title}"` : "your session proposal";

  const feedbackBlock = (improveHeading: string): string[] => {
    const block: string[] = [];
    const section = (heading: string, items: string[]) => {
      if (items.length > 0) block.push([heading, ...items.map((s) => `- ${oneLine(s)}`)].join("\n"));
    };
    section("What the panel appreciated:", input.feedback.liked);
    section(improveHeading, input.feedback.improve);
    return block;
  };

  let subject: string;
  let paragraphs: string[];
  switch (input.kind) {
    case "accept":
      subject = `Facilitate 2027 — ${subjectBase} has been accepted`;
      paragraphs = [
        `Thank you for submitting ${session} for the IAF Europe and Middle East Regional Conference, Facilitate 2027.`,
        "We are delighted to let you know that your session proposal has been accepted!",
        "We know how much thought goes into a proposal, and each proposal was evaluated carefully by 4 members of our international assessment panel. We will be in touch shortly with next steps and scheduling details.",
        "We have provided this feedback from our assessors so that you can consider these suggestions to further strengthen your session.",
        ...feedbackBlock("Suggestions to make the session even stronger:"),
        "We look forward to working with you at Facilitate2027 and are excited to see how you facilitate your session at the conference.",
      ];
      break;
    case "decline":
      subject = `Facilitate 2027 — outcome for ${subjectBase}`;
      paragraphs = [
        `Thank you for submitting ${session} for IAF Europe and Middle East Regional Conference, Facilitate 2027.`,
        "After much discussion, we are not able to offer your session proposal a place in the #Facilitate2027 programme.",
        "We know how much thought goes into a proposal, and each proposal was evaluated carefully by 4 members of our international assessment panel. We received many strong proposals this year from across the globe and had more applications than places. This was a difficult decision which involved not only needing to evaluate your proposal in itself, but also ensuring we create a balanced portfolio of sessions across the programme.",
        "We have shared the panel's feedback below.",
        ...feedbackBlock("What could make the proposal stronger:"),
        "There will be a second call for applications to fill specific gaps in the programme in early 2027 at a date to be confirmed. This will be communicated via the IAF Global Email to members and via our Linked In channel so do look out for the information. You may want to submit a different session topic to fill one of the gaps in our programme or choose to resubmit an improved version of this proposal.",
        "We do hope to see you at Facilitate 2027, and many thanks for sharing your proposals for a session with our team.",
      ];
      break;
    case "on_hold":
      subject = `Facilitate 2027 — ${subjectBase} is on hold`;
      paragraphs = [
        `Thank you for submitting ${session} for IAF Europe and Middle East Regional Conference, Facilitate 2027. We know how much thought goes into a proposal, and each proposal was evaluated carefully by 4 members of our assessment panel.`,
        "Your proposal was strong, however there were some comments raised by the assessors against the scoring criteria which affected your overall outcome and means your application is currently on hold.",
        `We would like to offer you the opportunity to respond to the feedback and to address some of these comments directly so that we can consider your application in the next wave of applications. If you would still like us to consider your application, please provide additional information and reflections on the panel’s feedback, using this link: ${ON_HOLD_FORM_URL} by Friday 8th January 2027, 14:15 UTC`,
        "The comments from the assessors included:",
        ...feedbackBlock("What could make the proposal stronger:"),
        "Alternatively, you may prefer to submit a different session proposal in our next call in early 2027 at a date to be confirmed. This call will seek to address specific gaps so that we have a balanced portfolio at our conference.",
        "Either way we do hope that we see you at #Facilitate27 as a session host or participant",
      ];
      break;
  }

  const body = [
    `Ref: ${input.refCode}`,
    name ? `Dear ${name},` : "Hello,",
    ...paragraphs,
    "Warm regards,\nThe Facilitate 2027 Session Selection Team",
  ].join("\n\n");

  return { subject, body };
}

function oneLine(s: string): string {
  return s.replace(/\s*\r?\n\s*/g, " ").trim();
}
