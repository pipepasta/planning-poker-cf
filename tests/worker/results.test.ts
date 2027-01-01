import { describe, expect, it } from "vite-plus/test";
import type { Card, DeckId } from "../../src/shared/deck.ts";
import { extremesOf, isConsensus, metricsFor, resultOf } from "../../src/shared/results.ts";

const fib = (...cards: Array<Card>) => ({ deck: "fibonacci" as DeckId, cards });
const shirt = (...cards: Array<Card>) => ({ deck: "tshirt" as DeckId, cards });

describe("average", () => {
	it.each([
		[fib("3", "5"), "4"],
		[fib("1", "2"), "1.5"],
		[fib("1", "1", "2"), "1.3"],
		[fib("5", "skip"), "5"],
		[fib("skip"), "-"],
		[fib(), "-"],
		[shirt("S", "M"), "-"],
	])("%j is %s", ({ deck, cards }, expected) => {
		expect(resultOf("average", deck, cards)).toBe(expected);
	});
});

describe("mode", () => {
	it.each([
		[fib("5", "5", "8"), "5"],
		[fib("8", "3", "8", "3", "1"), "3, 8"],
		[shirt("L", "S", "L"), "L"],
		[fib("skip", "skip", "2"), "2"],
		[fib(), "-"],
	])("%j is %s", ({ deck, cards }, expected) => {
		expect(resultOf("mode", deck, cards)).toBe(expected);
	});
});

describe("scrum", () => {
	it.each([
		[fib("5", "5"), "5"],
		[fib("3", "5"), "5"],
		[fib("8", "3", "5"), "5"],
		[fib("3", "8"), "discuss"],
		[fib("1", "2", "3", "5"), "discuss"],
		[fib("20", "13", "skip"), "20"],
		[shirt("M", "S"), "M"],
		[fib(), "-"],
	])("%j is %s", ({ deck, cards }, expected) => {
		expect(resultOf("scrum", deck, cards)).toBe(expected);
	});
});

describe("extremes", () => {
	it.each([
		[fib("8", "3", "5"), { 3: "lowest", 8: "highest" }],
		[fib("13", "2", "2"), { 2: "lowest", 13: "highest" }],
		[fib("100", "skip", "0.5"), { 0.5: "lowest", 100: "highest" }],
		[shirt("XL", "S", "M"), { S: "lowest", XL: "highest" }],
		[fib("5", "5", "skip"), {}],
		[fib("skip"), {}],
		[fib(), {}],
	])("%j are %j", ({ deck, cards }, expected) => {
		expect(Object.fromEntries(extremesOf(deck, cards))).toEqual(expected);
	});
});

describe("consensus", () => {
	it.each([
		[["5", "5"], true],
		[["5", "5", "5"], true],
		[["5"], false],
		[["5", "8"], false],
		[["5", "5", "skip"], false],
		[["skip", "skip"], false],
		[[], false],
	] satisfies Array<[Array<Card>, boolean]>)("%j is %s", (cards, expected) => {
		expect(isConsensus(cards)).toBe(expected);
	});
});

it("offers the average only for numeric decks", () => {
	expect(metricsFor("fibonacci")).toEqual(["average", "mode", "scrum"]);
	expect(metricsFor("tshirt")).toEqual(["mode", "scrum"]);
});
