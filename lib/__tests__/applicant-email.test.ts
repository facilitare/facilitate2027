import { describe, it, expect } from "vitest";
import { buildApplicantEmail, emailKindFor, firstName, ON_HOLD_FORM_URL, type EmailKind } from "@/lib/applicant-email";

const feedback = { liked: ["Clear purpose"], improve: ["More detail on\nthe first 10 minutes"] };
const build = (kind: EmailKind) => buildApplicantEmail({ kind, refCode: "W1-007", fullName: "Ana Maria Pop", sessionTitle: "Big Room", feedback });

describe("applicant email", () => {
  it("picks the email from the panel decision, none without one", () => {
    expect(emailKindFor("accept")).toBe("accept");
    expect(emailKindFor("decline")).toBe("decline");
    expect(emailKindFor("defer")).toBe("on_hold");
    expect(emailKindFor("standby")).toBeNull();
    expect(emailKindFor(null)).toBeNull();
  });

  it("personalises every email with ref, first name, title, feedback and signature", () => {
    expect(firstName("Ana Maria Pop")).toBe("Ana");
    for (const kind of ["accept", "decline", "on_hold"] as const) {
      const e = build(kind);
      expect(e.body.startsWith("Ref: W1-007\n\nDear Ana,\n\n")).toBe(true);
      expect(e.subject).toContain('"Big Room"');
      expect(e.body).toContain('your session proposal "Big Room"');
      expect(e.body).toContain("What the panel appreciated:\n- Clear purpose");
      expect(e.body).toContain("- More detail on the first 10 minutes");
      expect(e.body.endsWith("Warm regards,\nThe Facilitate 2027 Session Selection Team")).toBe(true);
    }
  });

  it("uses the right wording per outcome; only on hold carries the form link and deadline", () => {
    expect(build("accept").body).toContain("has been accepted!");
    expect(build("accept").body).toContain("Suggestions to make the session even stronger:");
    expect(build("decline").body).toContain("second call for applications");
    expect(build("decline").body).not.toContain(ON_HOLD_FORM_URL);
    expect(build("on_hold").body).toContain(`${ON_HOLD_FORM_URL} by Friday 8th January 2027, 14:15 UTC`);
    expect(build("accept").body).not.toContain(ON_HOLD_FORM_URL);
  });

  it("handles missing name, title and feedback", () => {
    const e = buildApplicantEmail({ kind: "accept", refCode: "W1-008", fullName: null, sessionTitle: null, feedback: { liked: [], improve: [] } });
    expect(e.body).toContain("Hello,");
    expect(e.body).toContain("submitting your session proposal for the IAF");
    expect(e.body).not.toContain("What the panel appreciated:");
  });
});
