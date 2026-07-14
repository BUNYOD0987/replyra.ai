import { describe, expect, test } from "bun:test";
import { escapeLikePattern, extractKeywords } from "../src/like";

describe("escapeLikePattern", () => {
  test("escapes % so it matches literally", () => {
    expect(escapeLikePattern("50%")).toBe("50\\%");
  });

  test("escapes _ so it matches literally", () => {
    expect(escapeLikePattern("user_name")).toBe("user\\_name");
  });

  test("escapes backslash itself", () => {
    expect(escapeLikePattern("a\\b")).toBe("a\\\\b");
  });

  test("leaves plain words untouched", () => {
    expect(escapeLikePattern("narx")).toBe("narx");
  });
});

describe("extractKeywords", () => {
  test("lowercases and keeps words longer than 3 chars", () => {
    expect(extractKeywords("Qancha NARX turadi")).toEqual([
      "qancha",
      "narx",
      "turadi",
    ]);
  });

  test("drops short words", () => {
    expect(extractKeywords("is it a fee")).toEqual([]);
  });

  test("caps at 5 keywords", () => {
    expect(
      extractKeywords("alpha bravo charlie delta echo foxtrot golf"),
    ).toHaveLength(5);
  });

  test("empty and whitespace-only queries yield no keywords", () => {
    expect(extractKeywords("")).toEqual([]);
    expect(extractKeywords("   ")).toEqual([]);
  });
});
