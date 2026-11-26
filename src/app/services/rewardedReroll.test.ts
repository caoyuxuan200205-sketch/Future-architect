import assert from "node:assert/strict";
import test from "node:test";
import { RewardedRerollGateway, type RewardedAd } from "./rewardedReroll.ts";

function fakeAd() {
  let onClose: (result?: { isEnded?: boolean }) => void = () => {};
  let onError: (error: unknown) => void = () => {};
  let shows = 0;
  const ad: RewardedAd = {
    load: async () => {},
    show: async () => { shows++; },
    onLoad: () => {},
    onError: (listener) => { onError = listener; },
    onClose: (listener) => { onClose = listener; },
  };
  return { ad, close: (isEnded: boolean) => onClose({ isEnded }), error: () => onError(new Error("no fill")), showCount: () => shows };
}

test("a full rewarded video allows exactly one reroll", async () => {
  const fake = fakeAd();
  const gateway = new RewardedRerollGateway(() => fake.ad);
  const first = gateway.watch();
  await Promise.resolve();
  assert.equal(fake.showCount(), 1);
  fake.close(true);
  assert.equal(await first, "completed");
  fake.close(true);
  const second = gateway.watch();
  await Promise.resolve();
  assert.equal(fake.showCount(), 2);
  fake.close(true);
  assert.equal(await second, "completed");
});

test("early close or missing ad never grants a reroll", async () => {
  const fake = fakeAd();
  const gateway = new RewardedRerollGateway(() => fake.ad);
  const pending = gateway.watch();
  await Promise.resolve();
  fake.close(false);
  assert.equal(await pending, "dismissed");
  assert.equal(await new RewardedRerollGateway(() => null).watch(), "unavailable");
});

test("no fill and repeat taps do not show or reward twice", async () => {
  const fake = fakeAd();
  const gateway = new RewardedRerollGateway(() => fake.ad);
  const pending = gateway.watch();
  assert.equal(await gateway.watch(), "unavailable");
  fake.error();
  assert.equal(await pending, "unavailable");
});

test("a failed show leaves the existing background unchanged", async () => {
  const fake = fakeAd();
  fake.ad.show = async () => { throw new Error("show failed"); };
  const gateway = new RewardedRerollGateway(() => fake.ad);
  assert.equal(await gateway.watch(), "unavailable");
});
