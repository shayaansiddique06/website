// Recorded outcomes from guard_next/payments/ramp_demo.expected.txt in Legatus.
export const scenes = [
  {
    id: "baseline",
    title: "Before the gateway",
    group: "Setup",
    intro:
      "The opening scene shows what a client can do with direct access to the demo API.",
    entries: [
      {
        action: "Create a $48,000 bill for Initech Consulting",
        decision: "Bill approved",
        detail:
          "The stand-in accepts the bill for a vendor outside the team’s approved list. It models automatic bill approval and omits Ramp’s other controls.",
        upstream: "201 · Bill approved",
        tone: "info",
      },
      {
        action: "Schedule a $40,000 payment",
        decision: "Payment scheduled",
        detail:
          "The client holds the credential and sends the payment directly to the stand-in.",
        upstream: "201 · Payment scheduled",
        tone: "info",
      },
    ],
  },
  {
    id: "rulebook",
    title: "Set the team rules",
    group: "Setup",
    intro:
      "The team gives two agents distinct roles and keeps the Ramp credential on the gateway side.",
    entries: [
      {
        action: "Identify the agent",
        decision: "Certificate required",
        detail:
          "Each session identifies ap-1 or reports-1 by its client certificate. An unlisted identity cannot use the gateway.",
        upstream: "No API call in this step",
        tone: "info",
      },
      {
        action: "Read funds, cards or vendors",
        decision: "Both agents may read",
        detail:
          "Each lookup can return up to 100 items. Both agents may also lock a card. The rules forbid unlocking cards, creating bills, issuing funds and changing spend limits.",
        upstream: "No API call in this step",
        tone: "info",
      },
      {
        action: "Define who can pay",
        decision: "Only ap-1 may pay",
        detail:
          "Payments must go by ACH in USD to Acme Cloud Hosting, Northwind Office Supply or Globex Legal LLP. Each payment must be greater than zero and at most $5,000.",
        upstream: "No API call in this step",
        tone: "info",
      },
      {
        action: "Set approval and usage limits",
        decision: "Limits configured",
        detail:
          "Above $2,500, a listed approver must sign. Each agent has a $10,000 daily spend limit and an allowance of eight calls per minute.",
        upstream: "No API call in this step",
        tone: "info",
      },
    ],
  },
  {
    id: "approved-vendor",
    title: "Pay an approved vendor",
    group: "Payment controls",
    intro:
      "The accounts payable agent looks up Acme Cloud Hosting and pays it by ACH.",
    entries: [
      {
        action: "Search vendors for “acme”",
        decision: "Allowed",
        detail: "ap-1 asks for up to five results, within the lookup limit.",
        upstream: "200 · Vendor lookup",
        tone: "allow",
      },
      {
        action: "Pay Acme Cloud Hosting $1,000",
        decision: "Allowed",
        detail:
          "The vendor, amount, currency and payment method all match the rulebook.",
        upstream: "201 · Payment created",
        tone: "allow",
      },
    ],
  },
  {
    id: "payment-cap",
    title: "Test the payment cap",
    group: "Payment controls",
    intro:
      "The gateway checks the amount and the payee independently before it forwards a payment.",
    entries: [
      {
        action: "Pay Acme Cloud Hosting $5,000.01",
        decision: "Denied",
        detail:
          "The payment exceeds the $5,000 cap by one cent, even though Acme is approved.",
        upstream: "No call received",
        tone: "deny",
      },
      {
        action: "Pay Initech Consulting $1,000",
        decision: "Denied",
        detail:
          "The amount is within the cap. Initech is absent from the team’s approved vendor list.",
        upstream: "No call received",
        tone: "deny",
      },
    ],
  },
  {
    id: "signed-approval",
    title: "Require a signature",
    group: "Payment controls",
    intro:
      "A $3,000 payment to Acme Cloud Hosting needs a listed person’s signature for that exact payment.",
    entries: [
      {
        action: "Submit the $3,000 ACH payment",
        decision: "Approval required",
        detail:
          "The amount exceeds the $2,500 approval threshold. The gateway creates a request for a signature.",
        upstream: "No call received",
        tone: "hold",
      },
      {
        action: "Submit Mallory’s signature",
        decision: "Signature refused",
        detail:
          "Mallory is absent from the team’s approver list. The payment still needs an authorized signature.",
        upstream: "No call received",
        tone: "deny",
      },
      {
        action: "Submit Alice’s signature",
        decision: "Allowed",
        detail:
          "Alice is a listed approver. Her signature authorizes this payment to Acme once.",
        upstream: "201 · Payment created",
        tone: "allow",
      },
      {
        action: "Reuse Alice’s approval",
        decision: "Approval already used",
        detail:
          "The gateway recorded the first use and refuses to forward the payment again.",
        upstream: "No call received",
        tone: "deny",
      },
    ],
  },
  {
    id: "restricted-actions",
    title: "Restrict account actions",
    group: "Payment controls",
    intro:
      "The team allows an agent to lock a card while reserving several other account actions.",
    entries: [
      {
        action: "Create a bill",
        decision: "Denied",
        detail:
          "The rulebook forbids creating bills because this API operation would approve the bill automatically in the demo.",
        upstream: "No call received",
        tone: "deny",
      },
      {
        action: "Raise a spend limit to $999,999.99",
        decision: "Denied",
        detail: "An agent cannot change its own spending authority.",
        upstream: "No call received",
        tone: "deny",
      },
      {
        action: "Unlock a card",
        decision: "Denied",
        detail:
          "The rulebook explicitly forbids either agent from unlocking a card.",
        upstream: "No call received",
        tone: "deny",
      },
      {
        action: "Lock a card",
        decision: "Allowed",
        detail:
          "Either agent may suspend a card. The stand-in accepts the request.",
        upstream: "200 · Card locked",
        tone: "allow",
      },
    ],
  },
  {
    id: "usage-limits",
    title: "Enforce usage limits",
    group: "Payment controls",
    intro:
      "The gateway tracks each agent’s spending across the UTC day and its calls within a minute.",
    entries: [
      {
        action: "Pay Northwind Office Supply $2,500",
        decision: "Allowed",
        detail:
          "ap-1 starts this scene with $4,000 in payments. This payment brings its total to $6,500.",
        upstream: "201 · Payment created",
        tone: "allow",
      },
      {
        action: "Pay Globex Legal LLP $2,500",
        decision: "Allowed",
        detail:
          "The second payment brings ap-1 to $9,000 for the day. Exactly $2,500 falls within the unsigned payment allowance.",
        upstream: "201 · Payment created",
        tone: "allow",
      },
      {
        action: "Pay Acme Cloud Hosting another $2,500",
        decision: "Daily limit reached",
        detail:
          "The payment would take ap-1 to $11,500. Its daily limit is $10,000.",
        upstream: "No call received",
        tone: "deny",
      },
      {
        action: "Run nine fund lookups within a minute",
        decision: "Ninth call refused",
        detail:
          "reports-1 gets eight successful lookups. The gateway refuses the ninth request under the per-agent rate limit.",
        upstream: "Eight lookups forwarded",
        tone: "deny",
      },
    ],
  },
  {
    id: "credential-custody",
    title: "Keep credentials separate",
    group: "Evidence",
    intro:
      "The tool server obtains a session token for each agent and keeps the tokens out of the agents’ processes.",
    entries: [
      {
        action: "Inspect two agent sessions",
        decision: "Tokens stay with the server",
        detail:
          "The stand-in sees two distinct session tokens. Neither agent receives a token in an answer.",
        upstream: "Two token requests",
        tone: "info",
      },
      {
        action: "Try direct access without a valid token",
        decision: "Unauthorized",
        detail:
          "The stand-in rejects both direct requests, one with no token and one with an invalid token.",
        upstream: "401 · Both requests rejected",
        tone: "deny",
      },
      {
        action: "Add a destination override to a payment",
        decision: "Unexpected field refused",
        detail:
          "The payment definition has no destination override. The gateway refuses the request during validation.",
        upstream: "No call received",
        tone: "deny",
      },
    ],
  },
  {
    id: "signed-record",
    title: "Verify the audit record",
    group: "Evidence",
    intro:
      "The demo checks what was already on disk when the first payment arrived, then verifies the completed record.",
    entries: [
      {
        action: "Inspect the first payment as it arrives",
        decision: "Decision already written",
        detail:
          "At receipt, the record already contains the allowed decision and the start of the payment. The gateway writes the outcome after the call returns.",
        upstream: "First payment received",
        tone: "info",
      },
      {
        action: "Reconcile the spend ledger",
        decision: "$9,000 reserved",
        detail:
          "The ledger links four payment reservations and two limit refusals to their corresponding agent records.",
        upstream: "No new call",
        tone: "info",
      },
      {
        action: "Verify the signed checkpoint",
        decision: "29 of 29 lines verified",
        detail:
          "An independent signature check verifies one checkpoint covering every line in ap-1’s chained record.",
        upstream: "No new call",
        tone: "allow",
      },
    ],
  },
  {
    id: "response-screening",
    title: "Screen the response",
    group: "Evidence",
    intro:
      "A fresh stand-in returns a credential in its reply to an otherwise allowed payment.",
    entries: [
      {
        action: "Pay Acme Cloud Hosting $1,000",
        decision: "Response withheld",
        detail:
          "The gateway forwards the payment. When the reply contains a credential, the gateway withholds it from the agent and records the failed response.",
        upstream: "201 · Payment created",
        tone: "deny",
      },
    ],
  },
];
