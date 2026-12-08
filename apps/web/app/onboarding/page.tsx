import { redirect } from "next/navigation";
import { getCurrentOrg, verifySession } from "../../lib/dal";
import { OnboardingForm } from "./onboarding-form";

interface Props {
  searchParams: Promise<{ new?: string; ref?: string }>;
}

export default async function OnboardingPage({ searchParams }: Props) {
  await verifySession();

  const params = await searchParams;
  const isAddingNew = params.new === "1";
  const referralCode = (params.ref ?? "").trim().toUpperCase() || undefined;

  // Only redirect away if the user arrived without the ?new=1 flag.
  // ?new=1 (from the "+ Add company" link) lets them create an additional org.
  if (!isAddingNew) {
    const existingOrg = await getCurrentOrg();
    if (existingOrg) redirect("/dashboard");
  }

  return (
    <div className="onboarding-shell">
      <div className="onboarding-panel">
      <div className="auth-card">
        <div className="auth-card-brand auth-card-brand--always">
          <img src="/icon-payroll-192.png" alt="" className="auth-card-mark" width={38} height={38} />
          <div>
            <div className="auth-card-name">Sky Payroll</div>
            <div className="auth-card-tagline">Give to Caesar. Give to Paul.</div>
          </div>
        </div>
        <h1>{isAddingNew ? "Add another company" : "Set up your business"}</h1>
        <p className="auth-sub">
          {isAddingNew
            ? "Create a new payroll account for a separate business entity."
            : "A few details and you’re ready to add your team."}
        </p>
        <OnboardingForm referralCode={referralCode} />
      </div>
      </div>
    </div>
  );
}
