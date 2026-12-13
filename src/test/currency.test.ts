import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

// The conversion lives in the app's plain script, so load that exact function from the file.
const script = readFileSync(resolve(process.cwd(), "public/shein-app.js"), "utf8");
const source = /function convertAmount\([\s\S]*?\n  }\n/.exec(script)?.[0] ?? "";

type Convert = (amount: number, from: string, to: string) => number;
function converter(state: { fxRate: number; usdRate: number }): Convert {
  return new Function("state", `${source}; return convertAmount;`)(state) as Convert;
}

describe("currency conversion", () => {
  const convert = converter({ fxRate: 412, usdRate: 3.83 });

  it("counts one dollar as 3.83 Saudi riyals", () => {
    expect(convert(1, "USD", "SAR")).toBeCloseTo(3.83, 6);
    expect(convert(3.83, "SAR", "USD")).toBeCloseTo(1, 6);
  });

  it("counts one Saudi riyal as 412 Yemeni rials", () => {
    expect(convert(1, "SAR", "YER")).toBeCloseTo(412, 6);
    expect(convert(412, "YER", "SAR")).toBeCloseTo(1, 6);
  });

  it("converts dollars to Yemeni rials through the Saudi riyal", () => {
    expect(convert(1, "USD", "YER")).toBeCloseTo(3.83 * 412, 6);
  });

  it("follows the dollar rate the merchant typed", () => {
    expect(converter({ fxRate: 412, usdRate: 3.75 })(2, "USD", "SAR")).toBeCloseTo(7.5, 6);
  });
});
