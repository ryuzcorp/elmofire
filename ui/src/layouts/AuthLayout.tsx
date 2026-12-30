import { Link, usePage } from "@ilha/inertia";
import { alert, alertDescription } from "coatx/alert";
import { badge } from "coatx/badge";
import { theme } from "coatx/themes.stylex";
import type { View } from "ilha";

export const AuthLayout = ({ children }: { children?: View }) => {
  const page = usePage();
  const platformName = String(page.props.platformName ?? "elmofire");

  return (
    <div class={`${theme("dark")} elmo-shell`}>
      <div class="elmo-container elmo-stack">
        <header class="elmo-row">
          <Link href="/auth/login" style="text-decoration:none;color:inherit;font-weight:700;letter-spacing:-0.02em">
            {platformName}
          </Link>
          <span class={badge({ variant: "outline" })}>BLADE Neocloud</span>
        </header>

        {page.flash.message ? (
          <div class={alert({ variant: "info" })}>
            <div class={alertDescription()}>{String(page.flash.message)}</div>
          </div>
        ) : null}

        <main>{children}</main>
      </div>
    </div>
  );
};
