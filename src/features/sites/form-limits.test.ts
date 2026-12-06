import { describe, expect, test } from "vitest";
import { allowFormSubmission, clientIp } from "./form-limits";

const req = (headers: Record<string, string>) =>
  new Request("http://localhost/api/forms/x/submit", {
    method: "POST",
    headers,
  });

describe("clientIp", () => {
  test("the address added by the proxy wins over what the visitor writes", () => {
    expect(clientIp(req({ "x-forwarded-for": "1.2.3.4, 9.9.9.9" }))).toBe(
      "9.9.9.9",
    );
    expect(
      clientIp(
        req({
          "cf-connecting-ip": "5.5.5.5",
          "x-forwarded-for": "1.2.3.4, 9.9.9.9",
        }),
      ),
    ).toBe("5.5.5.5");
    expect(
      clientIp(
        req({ "true-client-ip": "6.6.6.6", "x-forwarded-for": "1.2.3.4" }),
      ),
    ).toBe("6.6.6.6");
    expect(clientIp(req({}))).toBe("sconosciuto");
  });
});

describe("allowFormSubmission", () => {
  test("10 a minute per address and form", () => {
    const form = `f-${Math.random()}`;
    const results = Array.from({ length: 11 }, () =>
      allowFormSubmission(form, "1.1.1.1"),
    );
    expect(results.filter(Boolean)).toHaveLength(10);
    expect(allowFormSubmission(form, "2.2.2.2")).toBe(true);
  });

  test("a bot changing address every time is stopped by the per-form cap (60 a minute)", () => {
    const form = `f-${Math.random()}`;
    const results = Array.from({ length: 70 }, (_, i) =>
      allowFormSubmission(form, `10.0.0.${i}`),
    );
    expect(results.filter(Boolean)).toHaveLength(60);
  });
});
