import { Head } from "@ilha/inertia";
import { Button } from "@ilha/ui-sdk/button";
import { button } from "coatx/button";
import { card, cardContent, cardDescription, cardHeader, cardTitle } from "coatx/card";

interface EmailConfirmProps {
  email?: string;
  token?: string;
}

const EmailConfirm = (props: EmailConfirmProps) => (
  <>
    <Head title="Confirm Email Destination" />
    <section class={card()}>
      <div class={cardHeader()}>
        <h1 class={cardTitle()}>Confirm Email Destination</h1>
        <p class={cardDescription()}>
          Verify <strong>{props.email || "this address"}</strong> to receive inbound or forwarded mail from elmofire.
        </p>
      </div>
      <div class={cardContent()}>
        <Button class={button({ variant: "default" })}>Confirm Destination</Button>
      </div>
    </section>
  </>
);

export default EmailConfirm;
