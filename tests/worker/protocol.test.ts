import { describe, expect, it } from "vite-plus/test";
import { parseCommand } from "../../src/shared/protocol.ts";

const SECRET = "AAAAAAAAAAAAAAAAAAAAAA";
const named = (name: string) => parseCommand(JSON.stringify({ t: "rename", name }));

describe("parseCommand", () => {
	it.each([
		{ t: "hello", secret: SECRET, name: "Aki", spectating: true },
		{ t: "setSpectating", spectating: false },
		{ t: "leave" },
		{ t: "sync" },
		{ t: "vote", round: 1, card: "0.5" },
		{ t: "vote", round: 1, card: "skip" },
		{ t: "vote", round: 1, card: null },
		{ t: "reveal", round: 1 },
		{ t: "nextRound", round: 1 },
		{ t: "setDeck", round: 1, deck: "tshirt" },
		{ t: "setMetric", metric: "mode" },
		{ t: "timer", action: "pause" },
		{ t: "react", emoji: "👍" },
		{ t: "react", emoji: "❤️" },
		{ t: "react", emoji: "☕️" },
		{ t: "react", emoji: "👩🏽‍💻" },
	])("accepts %j", (command) => {
		expect(parseCommand(JSON.stringify(command))).toEqual(command);
	});

	it.each([
		"",
		"not json",
		"null",
		"[]",
		JSON.stringify({ t: "unknown" }),
		JSON.stringify({ t: "hello", secret: "short", name: "Aki", spectating: false }),
		JSON.stringify({ t: "hello", secret: SECRET, name: "Aki" }),
		JSON.stringify({ t: "setSpectating", spectating: "yes" }),
		JSON.stringify({ t: "vote", round: 1, card: "4" }),
		JSON.stringify({ t: "vote", round: "1", card: "5" }),
		JSON.stringify({ t: "vote", round: 1.5, card: "5" }),
		JSON.stringify({ t: "vote", card: "5" }),
		JSON.stringify({ t: "setDeck", round: 1, deck: "toString" }),
		JSON.stringify({ t: "react", emoji: "👍👍" }),
		JSON.stringify({ t: "react", emoji: "hi" }),
		JSON.stringify({ t: "react", emoji: "" }),
	])("rejects %s", (raw) => {
		expect(parseCommand(raw)).toBeNull();
	});
});

describe("names", () => {
	it("trims them", () => {
		expect(named("  Aki  ")).toEqual({ t: "rename", name: "Aki" });
	});

	it("counts what a person sees as one character", () => {
		const family = "👨‍👩‍👧‍👦";
		expect(named(family.repeat(24))).not.toBeNull();
		expect(named(family.repeat(25))).toBeNull();
		expect(named("あ".repeat(24))).not.toBeNull();
		expect(named("あ".repeat(25))).toBeNull();
	});

	it.each(["", "   ", "\u200B\u200B", "\u3164"])("rejects the invisible name %j", (name) => {
		expect(named(name)).toBeNull();
	});
});
