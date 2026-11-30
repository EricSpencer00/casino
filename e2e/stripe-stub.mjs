// Local stand-in for api.stripe.com in e2e runs. Creates fake Checkout sessions that "complete"
// by redirecting straight back to the site. The real Stripe test-mode path runs when
// STRIPE_E2E_REAL=1 and Eric's test keys are set as Worker secrets.
import { createServer } from "node:http";
let n = 0;
createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    if (req.method === "POST" && req.url === "/v1/checkout/sessions") {
      const p = new URLSearchParams(body);
      const id = `cs_test_stub_${Date.now()}_${++n}`;
      const url = p.get("success_url").replace("{CHECKOUT_SESSION_ID}", id);
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ id, url, metadata: { account: p.get("metadata[account]"), design: p.get("metadata[design]") } }));
      return;
    }
    res.writeHead(404).end("{}");
  });
}).listen(12111, "127.0.0.1", () => console.log("stripe stub on 12111"));
