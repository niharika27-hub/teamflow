export default function Privacy() {
  return (
    <section className="mx-auto max-w-2xl px-4 py-16 sm:px-6">
      <h1 className="text-3xl font-semibold tracking-tight">Privacy policy</h1>
      <p className="mt-2 rounded-lg border border-warn/30 bg-warn-soft px-3 py-2 text-sm text-warn">
        Placeholder: this page must be replaced with a real policy reviewed for your jurisdiction before launch.
      </p>
      <div className="mt-6 space-y-4 text-sm leading-relaxed text-muted">
        <p>TeamFlow stores the account details you provide (name, email address and a hashed password) and the content you create inside your organisations.</p>
        <p>Payment card details are handled entirely by Stripe and are never stored by this application.</p>
        <p>You can request deletion of your account and organisation data by contacting the administrator of this deployment.</p>
      </div>
    </section>
  );
}
