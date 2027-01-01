import { evictDurableObject } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { expect, it, vi } from "vite-plus/test";

const request = (path: string, headers: Record<string, string> = { Upgrade: "websocket" }) =>
	exports.default.fetch(`https://poker.test${path}`, { headers });

async function connect(path: string) {
	const response = await request(path);
	const ws = response.webSocket;
	if (!ws) {
		throw new Error(`No WebSocket, status ${response.status}`);
	}
	const received: Array<unknown> = [];
	const texts: Array<string> = [];
	ws.addEventListener("message", ({ data }) => {
		const text = String(data);
		texts.push(text);
		if (text.startsWith("{")) {
			received.push(JSON.parse(text));
		}
	});
	ws.accept();
	return { ws, received, texts };
}

const roomPath = (id: string) => `/api/rooms/${encodeURIComponent(id)}/ws`;

it("tells everyone how many people are connected", async () => {
	const a = await connect(roomPath("r1"));
	const b = await connect(roomPath("r1"));
	await vi.waitFor(() => expect(a.received.at(-1)).toEqual({ t: "online", count: 2 }));
	b.ws.close(1000);
	await vi.waitFor(() => expect(a.received.at(-1)).toEqual({ t: "online", count: 1 }));
});

it("keeps rooms separate", async () => {
	const a = await connect(roomPath("r2"));
	const b = await connect(roomPath("r3"));
	await vi.waitFor(() => expect(b.received).toEqual([{ t: "online", count: 1 }]));
	expect(a.received).toEqual([{ t: "online", count: 1 }]);
});

it("counts people who were there before the room hibernated", async () => {
	const a = await connect(roomPath("r4"));
	await evictDurableObject(exports.Room.getByName("r4"));
	const b = await connect(roomPath("r4"));
	await vi.waitFor(() => expect(b.received.at(-1)).toEqual({ t: "online", count: 2 }));
	await vi.waitFor(() => expect(a.received.at(-1)).toEqual({ t: "online", count: 2 }));
});

it("treats composed and decomposed Japanese IDs as the same room", async () => {
	const id = "ガイド";
	expect(id.normalize("NFD")).not.toBe(id);
	const a = await connect(roomPath(id));
	await connect(roomPath(id.normalize("NFD")));
	await vi.waitFor(() => expect(a.received.at(-1)).toEqual({ t: "online", count: 2 }));
});

it.each([
	"/api/rooms/%E0%A4%A/ws",
	"/api/rooms/a%20b/ws",
	"/api/rooms/a%2Fb/ws",
	"/api/rooms/abcdefghijklm/ws",
	"/api/other",
])("answers 404 to %s", async (path) => {
	expect((await request(path)).status).toBe(404);
});

it("asks for an upgrade when the request is plain HTTP", async () => {
	expect((await request(roomPath("r6"), {})).status).toBe(426);
});

it("answers ping", async () => {
	const a = await connect(roomPath("r5"));
	a.ws.send("ping");
	await vi.waitFor(() => expect(a.texts).toContain("pong"));
});

it("limits connections from one address", async () => {
	const headers = { Upgrade: "websocket", "CF-Connecting-IP": "203.0.113.9" };
	// The limiter starts over when the clock enters a new minute, so allow for one reset.
	let allowed = 0;
	let refused: number | undefined;
	while (refused === undefined && allowed <= 240) {
		const response = await request(roomPath("limit"), headers);
		if (response.webSocket) {
			allowed++;
			response.webSocket.accept();
			response.webSocket.close(1000);
		} else {
			refused = response.status;
		}
	}
	expect(refused).toBe(429);
	expect(allowed).toBeGreaterThanOrEqual(120);
});
