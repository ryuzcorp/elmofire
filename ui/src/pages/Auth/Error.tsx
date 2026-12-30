import { Head, Link } from "@ilha/inertia";
import { alert, alertDescription, alertTitle } from "coatx/alert";
import { button } from "coatx/button";
import { card, cardContent, cardFooter, cardHeader, cardTitle } from "coatx/card";

interface ErrorProps {
  code?: string;
  message?: string;
}

const ErrorPage = (props: ErrorProps) => (
  <>
    <Head title="Authentication Notice" />
    <section class={card()}>
      <div class={cardHeader()}>
        <h1 class={cardTitle()}>Access Restricted</h1>
      </div>
      <div class={cardContent()}>
        <div class={alert({ variant: "destructive" })}>
          <div class={alertTitle()}>{props.code ?? "auth_error"}</div>
          <div class={alertDescription()}>{props.message ?? "Unable to complete authentication request."}</div>
        </div>
      </div>
      <div class={cardFooter()}>
        <Link href="/auth/login" class={button({ variant: "outline" })}>
          Back to Sign in
        </Link>
      </div>
    </section>
  </>
);

export default ErrorPage;
