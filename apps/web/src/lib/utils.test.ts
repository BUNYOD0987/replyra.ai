import { expect, test } from "bun:test";
import { cn } from "./utils";

test("cn merges conflicting tailwind classes, last wins", () => {
  expect(cn("px-2", "px-4")).toBe("px-4");
});

test("cn drops falsy values", () => {
  expect(cn("a", false, null, undefined, "b")).toBe("a b");
});
