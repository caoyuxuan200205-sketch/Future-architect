import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { SCHOOL_NAMES, COMPANY_NAMES, PLACE_NAMES, fictionalizeText } from "./taptap-fictional-names.mjs";
import { fictionalizeSource } from "./taptap-fictionalize-source.mjs";

const gamePage = fs.readFileSync(new URL("../src/app/components/GamePage.tsx", import.meta.url), "utf8");

test("every selectable school and company has a fictional TapTap display name", () => {
  const schoolSection = gamePage.slice(gamePage.indexOf("const SCHOOLS_BY_TIER"), gamePage.indexOf("const TIER_LABELS"));
  const schools = [...schoolSection.matchAll(/"([^"]+)"/g)].map((match) => match[1]);
  const companySection = gamePage.slice(gamePage.indexOf("const COMPANIES:"), gamePage.indexOf("const ENDINGS:"));
  const companies = [...companySection.matchAll(/id: "[^"]+", name: "([^"]+)"/g)].map((match) => match[1]);
  const allowedOwnBrands = new Set(["大轩科技"]);
  assert.deepEqual(schools.filter((name) => !SCHOOL_NAMES[name]), []);
  assert.deepEqual(companies.filter((name) => !COMPANY_NAMES[name] && !allowedOwnBrands.has(name)), []);
  assert.ok(companySection.includes('id: "gad", name: IS_TAPTAP_BUILD ? "稿得建筑" : "gad"'));
});

test("TapTap source transform changes display text without changing IDs or asset paths", () => {
  const input = 'const row = { id: "tencent", name: "腾讯", school: "湖南大学", logo: "./assets/visuals/companies/tencent.webp" };\nconst card = <p>中央美术学院</p>;';
  const output = fictionalizeSource(input).code;
  assert.ok(output.includes('id: "tencent"'));
  assert.ok(output.includes('name: "腾慢"'));
  assert.ok(output.includes('school: "弗兰大学"'));
  assert.ok(output.includes('logo: "./assets/visuals/companies/tencent.webp"'));
  assert.ok(output.includes("<p>中庭美术学院</p>"));
  assert.equal(fictionalizeText("华南理工大学、理想"), "南溟理构大学、理象");
  assert.equal(fictionalizeText("去上海陆家嘴和北京西二旗实习"), "去申港金港嘴和北都码农谷实习");
});

test("fictional names cannot turn back into a real mapped name", () => {
  for (const [real, fictional] of Object.entries({ ...SCHOOL_NAMES, ...COMPANY_NAMES, ...PLACE_NAMES })) {
    assert.notEqual(real, fictional);
    assert.equal(fictionalizeText(fictional), fictional, `${real} -> ${fictional}`);
  }
});
