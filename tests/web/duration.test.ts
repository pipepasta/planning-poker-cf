import { expect, it } from "vite-plus/test";
import { elapsedMs, formatDuration } from "../../src/web/duration.ts";

it.each([
	[0, "00:00"],
	[59_999, "00:59"],
	[60_000, "01:00"],
	[3_599_000, "59:59"],
	[3_600_000, "01:00:00"],
])("formats %i ms as %s", (ms, text) => {
	expect(formatDuration(ms)).toBe(text);
});

it("adds the running time to what was counted before a pause", () => {
	expect(elapsedMs({ runningSince: 5000, accumulatedMs: 1000 }, 7000)).toBe(3000);
	expect(elapsedMs({ runningSince: null, accumulatedMs: 1000 }, 7000)).toBe(1000);
	expect(elapsedMs({ runningSince: 5000, accumulatedMs: 0 }, 4900)).toBe(0);
});
