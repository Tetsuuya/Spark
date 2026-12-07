import type { Metadata } from "next";
import { Callout, ContentPage, ContentSection, PointList } from "@/components/content-page";

export const metadata: Metadata = { title: "Privacy - Spark" };

const WHAT_HAPPENS = [
  { title: "Your voice", detail: "Goes directly to the person you’re talking to. We don’t record or store it." },
  { title: "Your messages", detail: "Pass through our server to the other person. We don’t save them." },
  {
    title: "Your choices",
    detail: "Your gender, who you want to talk to and your interests are used to match you, then forgotten.",
  },
  { title: "Your session", detail: "You get a random ID for each connection. It’s dropped when you disconnect." },
  {
    title: "Reports",
    detail: "If you report someone, we log the time and both random IDs. Never what was said.",
  },
  { title: "Cookies", detail: "We don’t use cookies for tracking or analytics." },
];

export default function Privacy() {
  return (
    <ContentPage
      current="/privacy"
      title="What we know about you."
      intro="Very little. You don’t need an account, and we don’t keep your conversations."
    >
      <ContentSection title="What happens to your data">
        <PointList points={WHAT_HAPPENS} />
      </ContentSection>

      <Callout title="Your IP address can be visible">
        Calls connect your device directly to the other person’s, so someone with technical know-how could see your IP
        address and roughly where you are. Use a VPN if you’d rather hide it.
      </Callout>

      <ContentSection title="Other things to know">
        <div className="flex flex-col gap-4 text-lg leading-normal text-mist">
          <p>We use Google’s STUN servers to help connect calls. They can see your IP address too.</p>
          <p>Spark is only for people aged 18 or older.</p>
          <p>If this policy changes, we’ll update this page. Questions? Contact us through our official channels.</p>
          <p>Last updated December 8, 2026.</p>
        </div>
      </ContentSection>
    </ContentPage>
  );
}
