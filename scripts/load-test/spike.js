import http from "k6/http";
import exec from "k6/execution";
import { check } from "k6";

const targetRps = Number(__ENV.TARGET_RPS ?? "1000");
const durationSeconds = Number(__ENV.DURATION_SECONDS ?? "10");
const preAllocatedVUs = Number(
  __ENV.PRE_ALLOCATED_VUS ?? String(Math.max(2000, targetRps * 2)),
);
const maxVUs = Number(
  __ENV.MAX_VUS ?? String(Math.max(6000, targetRps * 6)),
);

export const options = {
  discardResponseBodies: true,
  scenarios: {
    flash_sale_spike: {
      executor: "constant-arrival-rate",
      rate: targetRps,
      timeUnit: "1s",
      duration: `${durationSeconds}s`,
      preAllocatedVUs,
      maxVUs,
    },
  },
  thresholds: {
    http_req_failed: ["rate<0.05"],
    http_req_duration: ["p(95)<2000"],
  },
};

const orderServiceUrl = __ENV.ORDER_SERVICE_URL ?? "http://127.0.0.1:3000";
const productId = __ENV.PRODUCT_ID;

if (!productId) {
  throw new Error("PRODUCT_ID environment variable is required");
}

export default function () {
  const payload = JSON.stringify({
    productId,
    quantity: 1,
    userId: `k6-user-${exec.vu.idInTest}-${exec.scenario.iterationInTest}`,
  });

  const response = http.post(`${orderServiceUrl}/orders`, payload, {
    headers: {
      "Content-Type": "application/json",
    },
    tags: {
      scenario: "flash-sale-spike",
    },
  });

  check(response, {
    "order accepted": (res) => res.status === 201 || res.status === 200,
  });
}
