<script lang="ts">
	import type { ServerMessage } from "../shared/protocol.ts";
	import { PING, PONG, PROTOCOL_VERSION } from "../shared/protocol.ts";

	const PING_COUNT = 20;
	const HEARTBEAT_MS = 30_000;
	const roomPath = /^\/rooms\/([^/]+)$/.exec(location.pathname)?.[1];

	let online = $state<number>();
	let roundTripMs = $state<number>();
	let failed = $state(false);

	const median = (values: Array<number>) =>
		values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)];

	$effect(() => {
		if (roomPath === undefined) {
			return;
		}
		const socket = new WebSocket(`/api/rooms/${roomPath}/ws?v=${PROTOCOL_VERSION}`);
		const samples: Array<number> = [];
		let sentAt = 0;
		let heartbeat: ReturnType<typeof setInterval> | undefined;
		const ping = () => {
			sentAt = performance.now();
			socket.send(PING);
		};
		socket.addEventListener("open", () => {
			const secret = crypto.randomUUID().replaceAll("-", "").slice(0, 22);
			socket.send(JSON.stringify({ t: "hello", secret, name: "Guest" }));
			ping();
		});
		socket.addEventListener("close", () => {
			clearInterval(heartbeat);
			failed = true;
		});
		socket.addEventListener("message", ({ data }: MessageEvent<string>) => {
			if (data !== PONG) {
				const message: ServerMessage = JSON.parse(data);
				if (message.t === "state") {
					online = message.room.seats.filter(({ away }) => !away).length;
				}
				return;
			}
			if (heartbeat !== undefined) {
				return;
			}
			samples.push(performance.now() - sentAt);
			if (samples.length < PING_COUNT) {
				ping();
			} else {
				roundTripMs = median(samples);
				// Cloudflare may close idle WebSockets.
				heartbeat = setInterval(() => socket.send(PING), HEARTBEAT_MS);
			}
		});
		return () => {
			clearInterval(heartbeat);
			socket.close();
		};
	});
</script>

<main class="mx-auto flex max-w-sm flex-col gap-2 p-6">
	<h1 class="text-xl font-semibold">macaroni poker</h1>
	{#if roomPath === undefined}
		<p>Open a room URL to connect.</p>
	{:else if failed}
		<p role="alert">Disconnected. Reload to try again.</p>
	{:else if online === undefined}
		<p>Connecting…</p>
	{:else}
		<p>{online} connected</p>
		<p>
			Round trip:
			<span data-testid="rtt"
				>{roundTripMs === undefined ? "…" : `${Math.round(roundTripMs)} ms`}</span
			>
		</p>
	{/if}
</main>
