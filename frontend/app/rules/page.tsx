import type { Metadata } from "next";
import { Callout, ContentPage, ContentSection, PointList } from "@/components/content-page";

export const metadata: Metadata = { title: "Rules - Spark" };

const IN_A_CALL = [
  { title: "Be respectful", detail: "No harassment, bullying or hate speech." },
  { title: "Keep it clean", detail: "Sexual content gets you banned immediately." },
  { title: "No threats", detail: "That includes harm to yourself or anyone else." },
  { title: "Stay anonymous", detail: "Don’t share your full name, address, phone number or bank details." },
];

const NEVER_ALLOWED = [
  { title: "Anything illegal", detail: "Doing it, planning it or promoting it." },
  { title: "Spam and ads", detail: "Don’t promote products, services or other apps." },
  { title: "Impersonation", detail: "Don’t pretend to be someone else." },
  { title: "Harmful content", detail: "Nothing graphic, violent or distressing." },
];

export default function Rules() {
  return (
    <ContentPage
      current="/rules"
      title="Everyone here is a real person."
      intro="Treat them the way you’d want to be treated. Break these rules and you may be banned for good."
    >
      <ContentSection title="In a call">
        <PointList points={IN_A_CALL} />
      </ContentSection>
      <ContentSection title="Never allowed">
        <PointList points={NEVER_ALLOWED} />
      </ContentSection>
      <Callout title="You must be 18 or older">
        Feel unsafe? Press “Report and leave”. It ends the call straight away.
      </Callout>
    </ContentPage>
  );
}
