import { Head } from "@ilha/inertia";
import { Button } from "@ilha/ui-sdk/button";
import { button } from "coatx/button";
import { card, cardContent, cardDescription, cardHeader, cardTitle } from "coatx/card";

interface InviteAcceptProps {
  token?: string;
  project?: string;
}

const InviteAccept = (props: InviteAcceptProps) => (
  <>
    <Head title="Project Invitation" />
    <section class={card()}>
      <div class={cardHeader()}>
        <h1 class={cardTitle()}>Join {props.project || "project"}</h1>
        <p class={cardDescription()}>Accept this team invitation to deploy and inspect resources via `void`.</p>
      </div>
      <div class={`${cardContent()} elmo-row`}>
        <Button class={button({ variant: "default" })}>Accept Invitation</Button>
        <Button class={button({ variant: "outline" })}>Decline</Button>
      </div>
    </section>
  </>
);

export default InviteAccept;
