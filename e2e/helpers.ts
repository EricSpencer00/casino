import { createHmac } from "node:crypto";
import { execSync } from "node:child_process";
export const API = "http://127.0.0.1:8787/api";
export const WHSEC = "whsec_local_e2e_only"; // matches worker/.dev.vars, local only

export function signed(event: object) {
  const payload = JSON.stringify(event);
  const t = Math.floor(Date.now() / 1000);
  const v1 = createHmac("sha256", WHSEC).update(`${t}.${payload}`).digest("hex");
  return { payload, header: `t=${t},v1=${v1}` };
}

/** Local D1 only: used to fast-forward the 30-day lock in tests. */
export function d1(sql: string) {
  execSync(`npx wrangler d1 execute ericbucks --local --command ${JSON.stringify(sql)}`, { cwd: new URL("../worker", import.meta.url).pathname, stdio: "pipe" });
}
