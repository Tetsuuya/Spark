import type { Metadata } from "next";
import { ContentPage, ContentSection, PointList } from "@/components/content-page";

export const metadata: Metadata = { title: "About - Spark" };

const FEATURES = [
  { title: "Voice first", detail: "Talk out loud, and type in the chat when you need to." },
  { title: "Anonymous", detail: "No account, no profile and no name." },
  { title: "Matched by interest", detail: "Add a few interests and we’ll look for someone who shares them." },
  { title: "Easy to move on", detail: "Not the right conversation? Press “Next person”." },
];

const STEPS = [
  "Say who you are and who you’d like to talk to.",
  "Press “Start talking” and allow your microphone.",
  "Wait while we find someone.",
  "Talk for as long as you like.",
];

export default function About() {
  return (
    <ContentPage
      current="/about"
      title="A phone call with someone new."
      intro="Spark connects you with a stranger by voice. No profiles and no permanent records, just a conversation that’s gone when it’s over."
    >
      <ContentSection title="What it’s like">
        <PointList points={FEATURES} />
      </ContentSection>
      <ContentSection title="How it works">
        <ol className="flex list-decimal flex-col gap-2.5 pl-6 text-lg leading-normal text-mist">
          {STEPS.map((step) => (
            <li key={step} className="pl-2">
              {step}
            </li>
          ))}
        </ol>
      </ContentSection>
    </ContentPage>
  );
}
