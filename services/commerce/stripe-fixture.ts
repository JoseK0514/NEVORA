import Stripe from "stripe";
type Metadata = Record<string, string>;
type Price = {
  id: string;
  livemode: boolean;
  tax_behavior?: string;
  active: boolean;
  unit_amount: number;
  currency: string;
  type: string;
  product: string;
  recurring: { interval: string; interval_count: number };
};
export type FixtureSubscription = {
  id: string;
  livemode: boolean;
  object: string;
  customer: string;
  status: string;
  pending_update?: {expires_at:number}|null;
  schedule?: string|null;
  cancel_at_period_end?: boolean;
  metadata: Metadata;
  automatic_tax: { enabled: boolean; disabled_reason: string | null };
  items: {
    data: {
      id: string;
      quantity: number;
      price: Price;
      current_period_start: number;
      current_period_end: number;
    }[];
  };
  latest_invoice: { id: string; created: number };
};
type Session = {
  id: string;
  object: string;
  customer: string;
  mode: string;
  status: string;
  url: string;
  expires_at: number;
  metadata: Metadata;
  setup_intent: {
    id: string;
    status: string;
    payment_method: string;
    customer: string;
  };
  subscription: string | null;
  automatic_tax: { enabled: boolean };
};
export class StripeFixture {
  readonly prices = new Map<string, Price>([
    // The tiers on sale (docs/native/pricing-and-subscription-contract.md), then the legacy small and team.
    ...([["up30", 1700], ["up50", 2700], ["up100", 4500]] as const).map(([plan, amount]) => [`price_${plan}`, {
      id: `price_${plan}`, livemode: false, active: true, unit_amount: amount, currency: "usd", type: "recurring",
      product: "prod_nevora", recurring: { interval: "month", interval_count: 1 },
    }] as [string, Price]),
    [
      "price_small",
      {
        id: "price_small",
        livemode: false,
        active: true,
        unit_amount: 1900,
        currency: "usd",
        type: "recurring",
        product: "prod_nevora",
        recurring: { interval: "month", interval_count: 1 },
      },
    ],
    [
      "price_team",
      {
        id: "price_team",
        livemode: false,
        active: true,
        unit_amount: 2900,
        currency: "usd",
        type: "recurring",
        product: "prod_nevora",
        recurring: { interval: "month", interval_count: 1 },
      },
    ],
  ]);
  readonly customers = new Map<
    string,
    { id: string; object: string; email: string; metadata: Metadata }
  >();
  readonly subscriptions = new Map<string, FixtureSubscription>();
  readonly sessions = new Map<string, Session>();
  readonly payments = new Map<
    string,
    { end: number; price: string; amount: number; lineAmount?:number; automatic_tax?: { enabled: boolean; status: string | null; disabled_reason: string | null } }[]
  >();
  readonly openInvoices = new Set<string>();
  readonly portalConfigurations = new Map(['up30','up50','up100'].map(plan=>[`bpc_${plan}`,{
    id:`bpc_${plan}`,object:'billing_portal.configuration',active:true,livemode:false,
    features:{subscription_update:{enabled:true,default_allowed_updates:['price'],billing_cycle_anchor:'unchanged',proration_behavior:'always_invoice',trial_update_behavior:'continue_trial',schedule_at_period_end:{conditions:[{type:'decreasing_item_amount'}]},products:[{product:'prod_nevora',prices:[`price_${plan}`],adjustable_quantity:{enabled:false}}]}},
  }]));
  readonly counts = new Map<string, number>();
  readonly unavailableSubscriptions = new Set<string>();
  readonly requests: { method: string; path: string; form: URLSearchParams }[] =
    [];
  readonly cache = new Map<string, { body: string; value: unknown }>();
  loseCheckoutResponse = false;
  failCheckoutBeforeCreate = false;
  accountId = "acct_fictional";
  unavailableAccount = false;
  taxLocationValid = true;
  readonly products = new Map([
    ["prod_nevora", { id: "prod_nevora", object: "product", tax_code: "txcd_10103000" }],
  ]);
  readonly client: Stripe;
  constructor(private readonly checkoutPath: "/c/pay/" | "/g/pay/" = "/c/pay/") {
    this.client = new Stripe("sk_test_fictional", {
      httpClient: Stripe.createFetchHttpClient((input, init) =>
        this.fetch(input, init),
      ),
      maxNetworkRetries: 0,
    });
  }
  private metadata(form: URLSearchParams, prefix = "metadata"): Metadata {
    return Object.fromEntries(
      [...form]
        .filter(([key]) => key.startsWith(`${prefix}[`))
        .map(([key, value]) => [key.slice(prefix.length + 1, -1), value]),
    );
  }
  private response(value: unknown, status = 200) {
    return new Response(JSON.stringify(value), {
      status,
      headers: {
        "content-type": "application/json",
        "request-id": "req_fixture",
      },
    });
  }
  private list(data: unknown[]) {
    return { object: "list", data, has_more: false, url: "/v1/fixture" };
  }
  createSubscription(
    customer: string,
    priceId: string,
    metadata: Metadata,
    trialEnd?: number,
  ) {
    const id = `sub_fixture_${this.subscriptions.size + 1}`,
      price = this.prices.get(priceId);
    if (!price) throw Error("unknown_fixture_price");
    const subscription: FixtureSubscription = {
      id,
      livemode: false,
      object: "subscription",
      customer,
      status: trialEnd ? "trialing" : "active",
      metadata,
      automatic_tax: { enabled: false, disabled_reason: null },
      items: {
        data: [
          {
            id:`si_${id}`,
            quantity: 1,
            price,
            current_period_start: 1794052800,
            current_period_end: 1799236800,
          },
        ],
      },
      latest_invoice: { id: "in_fixture", created: 1794052800 },
    };
    this.subscriptions.set(id, subscription);
    return subscription;
  }
  complete(id: string) {
    const session = this.sessions.get(id);
    if (!session) throw Error("missing_fixture_checkout");
    session.status = "complete";
    if (session.mode === "subscription" && !session.subscription) {
      const sub = this.createSubscription(
        session.customer,
        session.metadata.nevora_price,
        {
          nevora_business_id: session.metadata.nevora_business_id,
          nevora_checkout_operation: session.metadata.nevora_checkout_operation,
        },
      );
      sub.automatic_tax.enabled = session.automatic_tax.enabled;
      session.subscription = sub.id;
    }
    return session;
  }
  markPaid(id: string, end = 1799236800) {
    const sub = this.subscriptions.get(id);
    if (!sub) throw Error("missing_fixture_subscription");
    sub.status = "active";
    const price = sub.items.data[0].price;
    this.payments.set(id, [
      ...(this.payments.get(id) ?? []),
      { end, price: price.id, amount: price.unit_amount, automatic_tax: { enabled: sub.automatic_tax.enabled, status: sub.automatic_tax.enabled ? "complete" : null, disabled_reason: sub.automatic_tax.disabled_reason } },
    ]);
  }
  private async fetch(
    input: RequestInfo | URL,
    init?: RequestInit,
  ): Promise<Response> {
    const url = new URL(
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.href
            : input.url,
      ),
      method = init?.method ?? "GET",
      body = String(init?.body ?? ""),
      form = new URLSearchParams(body),
      key = new Headers(init?.headers).get("idempotency-key");
    this.requests.push({ method, path: url.pathname, form });
    if (url.pathname === "/v1/checkout/sessions" && method === "POST" && this.failCheckoutBeforeCreate) {
      this.failCheckoutBeforeCreate = false;
      throw Error("Simulated failure before provider checkout creation");
    }
    if (method === "POST" && key && this.cache.has(key)) {
      const cached = this.cache.get(key)!;
      return cached.body === body
        ? this.response(cached.value)
        : this.response(
            {
              error: {
                type: "idempotency_error",
                message: "Parameters changed for the same operation",
              },
            },
            400,
          );
    }
    let value: unknown;
    if (url.pathname === "/v1/account") {
      if (this.unavailableAccount)
        return this.response({error:{type:"api_error",message:"Fixture account unavailable"}},503);
      value = { id: this.accountId, object: "account" };
    } else if (url.pathname === "/v1/customers" && method === "GET")
      value = this.list(
        [...this.customers.values()].filter(
          (c) => c.email === url.searchParams.get("email"),
        ),
      );
    else if (url.pathname === "/v1/customers" && method === "POST") {
      const customer = {
        id: `cus_fixture_${this.customers.size + 1}`,
        object: "customer",
        email: form.get("email")!,
        metadata: this.metadata(form),
      };
      this.customers.set(customer.id, customer);
      value = customer;
    } else if (url.pathname.startsWith("/v1/customers/"))
      value = this.customers.get(url.pathname.split("/").at(-1)!);
    else if (url.pathname.startsWith("/v1/prices/"))
      value = this.prices.get(url.pathname.split("/").at(-1)!);
    else if (url.pathname.startsWith("/v1/products/"))
      value = this.products.get(url.pathname.split("/").at(-1)!);
    else if (url.pathname === "/v1/subscriptions" && method === "GET")
      value = this.list(
        [...this.subscriptions.values()].filter(
          (s) => s.customer === url.searchParams.get("customer"),
        ),
      );
    else if (url.pathname === "/v1/subscriptions" && method === "POST") {
      if (form.get("automatic_tax[enabled]") === "true" && !this.taxLocationValid)
        return this.response({error:{type:"invalid_request_error",code:"customer_tax_location_invalid",message:"Fixture tax location missing"}},400);
      const created = this.createSubscription(
        form.get("customer")!,
        form.get("items[0][price]")!,
        this.metadata(form),
        Number(form.get("trial_end")) || undefined,
      );
      created.automatic_tax.enabled = form.get("automatic_tax[enabled]") === "true";
      value = created;
    }
    else if (url.pathname.startsWith("/v1/subscriptions/")) {
      const id = url.pathname.split("/").at(-1)!;
      if (this.unavailableSubscriptions.has(id))
        return this.response(
          {
            error: {
              type: "api_error",
              message: "Fixture subscription temporarily unavailable",
            },
          },
          503,
        );
      value = this.subscriptions.get(id);
    } else if (url.pathname === "/v1/checkout/sessions" && method === "GET")
      value = this.list(
        [...this.sessions.values()].filter(
          (s) => s.customer === url.searchParams.get("customer"),
        ),
      );
    else if (url.pathname === "/v1/checkout/sessions" && method === "POST") {
      const idPrefix = this.checkoutPath === "/g/pay/" ? "cs_test_fixture" : "cs_fixture_";
      const id = `${idPrefix}${this.sessions.size + 1}`;
      const customer = form.get("customer")!;
      const session: Session = {
        id,
        object: "checkout.session",
        customer,
        mode: form.get("mode")!,
        status: "open",
        url: `https://checkout.stripe.com${this.checkoutPath}${id}`,
        expires_at:
          Number(form.get("expires_at")) ||
          Math.floor(Date.now() / 1000) + 86400,
        metadata: this.metadata(form),
        setup_intent: {
          id: `seti_${id}`,
          status: "succeeded",
          payment_method: "pm_fixture",
          customer,
        },
        subscription: null,
        automatic_tax: { enabled: form.get("automatic_tax[enabled]") === "true" },
      };
      this.sessions.set(id, session);
      value = session;
    } else if (url.pathname.startsWith("/v1/checkout/sessions/"))
      value = this.sessions.get(url.pathname.split("/").at(-1)!);
    else if (url.pathname === "/v1/invoices") {
      const id = url.searchParams.get("subscription")!;
      if(url.searchParams.get('status')==='open')return this.response(this.list(this.openInvoices.has(id)?[{id:'in_open_fixture',status:'open'}]:[]));
      value = this.list(
        [...(this.payments.get(id) ?? [])]
          .reverse()
          .map((payment, index) => ({
            id: `in_paid_${index}`,
            object: "invoice",
            status: "paid",
            amount_paid: payment.amount,
            currency: "usd",
            automatic_tax: payment.automatic_tax ?? { enabled: false, status: null, disabled_reason: null },
            total_taxes: [],
            lines: {
              data: [
                {
                  amount:payment.lineAmount??payment.amount,
                  period: { start: 1794052800, end: payment.end },
                  pricing: { price_details: { price: payment.price } },
                },
                ...(payment.lineAmount===undefined?[]:[{amount:payment.amount-payment.lineAmount,period:{start:1794052800,end:payment.end},pricing:{price_details:{price:'price_unrelated'}}}]),
              ],
            },
          })),
      );
    } else if (url.pathname.startsWith('/v1/billing_portal/configurations/'))value=this.portalConfigurations.get(url.pathname.split('/').at(-1)!);
    else if (url.pathname === "/v1/billing_portal/sessions")
      value = {
        id: "bps_fixture",
        object: "billing_portal.session",
        url: "https://billing.stripe.com/p/session_fixture",
      };
    else
      throw Error(`Unimplemented fixture endpoint: ${method} ${url.pathname}`);
    if (value === undefined)
      return this.response(
        {
          error: {
            type: "invalid_request_error",
            message: "Fixture object not found",
          },
        },
        404,
      );
    if (method === "POST" && key) this.cache.set(key, { body, value });
    if (
      method === "POST" &&
      url.pathname === "/v1/checkout/sessions" &&
      this.loseCheckoutResponse
    ) {
      this.loseCheckoutResponse = false;
      throw Error("Simulated lost successful checkout response");
    }
    return this.response(value);
  }
}
