import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { CLOSE } from "../../src/shared/protocol.ts";
import type { Status } from "../../src/web/connection.ts";
import { Connection } from "../../src/web/connection.ts";
import { FakeSocket } from "./fake-socket.ts";

let sockets: Array<FakeSocket>;
let statuses: Array<Status>;
let connection: Connection;

const latest = (): FakeSocket => {
	const socket = sockets.at(-1);
	if (!socket) {
		throw new Error("No socket was opened");
	}
	return socket;
};
const status = () => statuses.at(-1);

beforeEach(() => {
	vi.useFakeTimers();
	sockets = [];
	statuses = [];
	connection = new Connection({
		openSocket: (events) => {
			const socket = new FakeSocket(events);
			sockets.push(socket);
			return socket;
		},
		hello: () => ({ t: "hello", secret: "s".repeat(22), name: "ann", spectating: false }),
		onMessage: () => {},
		onStatus: (next) => statuses.push(next),
		random: () => 1,
	});
	connection.start();
});
afterEach(() => {
	connection.stop();
	vi.useRealTimers();
});

describe("connecting", () => {
	it("says hello, and counts as open once the room answers", () => {
		latest().open();
		expect(latest().commands).toEqual([
			{ t: "hello", secret: "s".repeat(22), name: "ann", spectating: false },
		]);
		expect(status()).toEqual({ state: "connecting" });
		latest().join();
		expect(status()).toEqual({ state: "open" });
	});

	it("gives up on an attempt that gets no answer in 10 seconds", () => {
		vi.advanceTimersByTime(9999);
		expect(status()).toEqual({ state: "connecting" });
		vi.advanceTimersByTime(1);
		expect(latest().closed).toBe(true);
		expect(status()).toEqual({ state: "waiting" });
	});
});

describe("reconnecting", () => {
	it("waits twice as long after each failure, up to 15 seconds", () => {
		for (const delay of [500, 1000, 2000, 4000, 8000, 15_000, 15_000]) {
			const attempts = sockets.length;
			latest().drop();
			vi.advanceTimersByTime(delay - 1);
			expect(sockets).toHaveLength(attempts);
			vi.advanceTimersByTime(1);
			expect(sockets).toHaveLength(attempts + 1);
		}
	});

	it("starts over with short waits after a successful connection", () => {
		for (let i = 0; i < 5; i++) {
			latest().drop();
			vi.advanceTimersByTime(15_000);
		}
		latest().join();
		latest().drop();
		const attempts = sockets.length;
		vi.advanceTimersByTime(500);
		expect(sockets).toHaveLength(attempts + 1);
	});

	it("waits longer when the server says there were too many messages", () => {
		latest().drop(CLOSE.tooMany);
		vi.advanceTimersByTime(29_999);
		expect(sockets).toHaveLength(1);
		vi.advanceTimersByTime(1);
		expect(sockets).toHaveLength(2);
	});

	it.each([1000, 1006, CLOSE.serverOutdated, CLOSE.idle])(
		"tries again after close code %i",
		(code) => {
			latest().drop(code);
			expect(status()).toEqual({ state: "waiting" });
		},
	);

	it.each([
		[CLOSE.pageOutdated, "outdated"],
		[CLOSE.badMessage, "error"],
		[CLOSE.roomFull, "full"],
	] as const)("stops after close code %i", (code, reason) => {
		latest().drop(code);
		expect(status()).toEqual({ state: "stopped", reason });
		vi.advanceTimersByTime(60_000);
		connection.wake();
		expect(sockets).toHaveLength(1);
	});

	it("does not wait when asked to reconnect now", () => {
		latest().drop();
		connection.wake();
		expect(sockets).toHaveLength(2);
		vi.advanceTimersByTime(500);
		expect(sockets).toHaveLength(2);
	});

	it("ignores events from a socket it gave up on", () => {
		const old = latest();
		vi.advanceTimersByTime(10_500);
		latest().join();
		old.join();
		old.drop(CLOSE.roomFull);
		expect(status()).toEqual({ state: "open" });
	});
});

describe("noticing a dead connection", () => {
	it("pings every 30 seconds and carries on while answered", () => {
		latest().join();
		for (let i = 1; i <= 5; i++) {
			vi.advanceTimersByTime(30_000);
			expect(latest().pings).toBe(i);
			latest().receive("pong");
		}
		expect(sockets).toHaveLength(1);
	});

	it("reconnects when a ping is not answered in 10 seconds", () => {
		latest().join();
		vi.advanceTimersByTime(39_999);
		expect(status()).toEqual({ state: "open" });
		vi.advanceTimersByTime(1);
		expect(status()).toEqual({ state: "waiting" });
	});

	it("asks for the state on waking, and reconnects without an answer in 5 seconds", () => {
		latest().join();
		connection.wake();
		expect(latest().commands.at(-1)).toEqual({ t: "sync" });
		vi.advanceTimersByTime(5000);
		expect(status()).toEqual({ state: "waiting" });
	});

	it("keeps the connection when the room answers on waking", () => {
		latest().join();
		connection.wake();
		latest().join();
		vi.advanceTimersByTime(5000);
		expect(status()).toEqual({ state: "open" });
	});
});

describe("sending", () => {
	it("drops commands unless the connection is open", () => {
		expect(connection.send({ t: "reveal", round: 1 })).toBe(false);
		latest().join();
		expect(connection.send({ t: "reveal", round: 1 })).toBe(true);
		latest().drop();
		expect(connection.send({ t: "reveal", round: 1 })).toBe(false);
		vi.advanceTimersByTime(500);
		latest().join();
		expect(latest().commands.map(({ t }) => t)).toEqual(["hello"]);
	});

	it("does nothing more once stopped", () => {
		latest().join();
		connection.stop();
		expect(latest().closed).toBe(true);
		vi.advanceTimersByTime(60_000);
		expect(sockets).toHaveLength(1);
	});
});
