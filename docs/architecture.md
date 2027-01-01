# Technology choices and architecture

For exact behavior, see the [detailed design](detailed-design.md).

## Requirements

| Area | Requirement |
|---|---|
| Joining | A name is enough. Enter a room ID, create a room, or follow a link |
| Voting | Pick from a Fibonacci or T-shirt deck, or skip. Take the vote back before the reveal. Nobody sees another person's card before the reveal |
| Spectating | Watch without voting. Switch between voter and spectator at any time |
| Reveal | Happens by itself once every voter has voted. Anyone can also reveal by hand |
| Result | Shows one of Average, Mode, or Scrum, chosen for the room. Marks the lowest and highest votes when they differ. Celebrates consensus |
| Flow | Start the next round. Pause, resume, and reset the timer |
| Reactions | Send an emoji to everyone |
| Personal settings | Change your name and one of five themes |
| Connection | Reconnects by itself |

These rules also hold:

- A lost connection keeps the seat and the vote.
- The automatic reveal never waits for a spectator, and a spectator never has a vote.
- A missing vote is never turned into a Skip.
- Two people who press **Next round** together advance one round, not two.
- A person alone in a room gets no automatic reveal and no celebration.

## Overview

```text
Browser (Svelte)
   │ page files                    │ WebSocket
   ▼                               ▼
Static assets ───── one Worker ───── /api/rooms/:id/ws
                                   │ limits connections, then forwards
                                   ▼
                        Room (Durable Object, one per room)
                          ├─ open WebSockets
                          ├─ room state (stored in SQLite)
                          └─ alarm (absent people and expiry)
```

There is no HTTP API. The page talks to the server over a single WebSocket.

## Technology choices

| Area | Choice | Main alternative, and why not |
|---|---|---|
| Hosting | One Worker with static assets | A separate Pages project adds a second deployment and no benefit |
| Rooms | Durable Objects with the Hibernation API | D1 and KV give simultaneous actions in one room no place to be ordered |
| Storage | SQLite inside the Durable Object | Nothing searches across rooms, so D1 is not needed |
| Server library | None | One route does not need Hono. PartyServer and the Agents SDK add a layer for little use. Void is covered below |
| UI | Svelte 5 | React with Motion is about 6.6 times larger for the same animation, as shown below |
| Rendering | Single-page app | A room's content is only known after connecting, so server rendering gains nothing |
| Routing | Written by hand for `/` and `/rooms/:id` | A router is too much for two routes |
| CSS | Tailwind CSS 4 with CSS variables | A theme is two hue values, and every color is derived from them |
| Dialogs | The native `<dialog>` element | It already handles focus and the Escape key |
| Emoji | `emoji-picker-element` with self-hosted data | The app does not depend on an outside CDN |
| Validation | Valibot | One definition gives both the type and the check, and only the functions in use are bundled |
| Toolchain | Vite+, `cf`, and `cloudflare.config.ts` | This is Cloudflare's default for new projects. Wrangler is for existing ones |
| Tests | Vitest with `@cloudflare/vitest-plugin`, fast-check, and Playwright | Hibernation and disconnects are tested in the real Workers runtime |
| CI and deployment | Workers Builds | GitHub Actions would need a Cloudflare key. Each branch gets a preview |

### Why Svelte

The app is at its best when cards move: played, turned over, and rearranged. Svelte has transitions and list animations built in.

This is the production JavaScript of the smallest page that moves a card from the hand to a seat:

| | After gzip |
|---|---|
| Svelte 5 | 17.9 KB |
| React 19 with Motion | 117.6 KB |

This is the difference between the two starting points. The ratio shrinks as the app grows.

The card that flies to a seat does not use Svelte's `crossfade`, because the chosen card stays marked in the hand. It is a copy moved with the browser's `element.animate()`.

There is a drawback. TypeScript 7 support in `svelte-check` is experimental and needs `@sveltejs/ts-content-mapper`. If it causes trouble, move back to TypeScript 6.

### Why not Void

Void's `defineRoom()` offers rooms with typed WebSocket messages and reconnection. That is close to what this app needs, but version 1.22.0 cannot do two things:

- Set an alarm on a room. The app needs one to remove absent people and to delete the room after 8 hours.
- Choose where a room is created.

`defineDurableState()` has alarms, but it is a separate Durable Object from the WebSocket room, so the room's state would live in two places. The app also has no use for Void's database, authentication, or server rendering.

Look at Void again if `defineRoom()` gains alarms.

## Main design decisions

### No sign-in

On the first visit, the browser creates a secret and keeps it in `localStorage`. It sends the secret with the name in the first message after connecting. The server finds the seat by the secret's hash.

There is no signed cookie. Anyone could get one anonymously, so a signature would protect nothing more. Without it, there are no keys to manage and no sign-in API.

- The secret never appears in a URL, because URLs end up in logs.
- Other people see only a public ID that is created per room.
- Someone who opens an invitation is asked for a name on the room's own page. There is no separate sign-in page.

### Send the whole room every time

After every change, each person receives the whole room as they may see it. Before the reveal, other people's cards are left out.

There are no partial updates. A room holds at most 30 people, so the whole state is small, and one message is enough to recover from a missed update or a reconnection. Reactions are not state. They are passed on and not stored.

### Commands carry a round number

Votes, reveals, and **Next round** include the round the person was looking at. The server ignores a command for any other round. Simultaneous or late commands therefore cannot damage the room.

### A spectator is a seat that does not vote

Voters and spectators both have a seat, which records the role. Names, presence, reactions, and the limit on people therefore work the same for both. Apart from voting, a spectator can do everything a voter can, so a facilitator can run the room without a vote.

Everyone starts as a voter and can become a spectator in the settings. The browser remembers the last role chosen and sends it in `hello`. It applies only to a new seat. Someone who returns to their seat keeps its role, so an old tab that reconnects cannot take back a vote.

### Presence comes from connections

Whether someone is connected is not stored. It is worked out each time from the connections that the Durable Object holds. Only the time a person went away is stored.

| Time away | What happens |
|---|---|
| Under 15 seconds | Treated as a brief drop. The automatic reveal waits for them |
| 15 seconds or more | The automatic reveal no longer waits for them |
| 10 minutes or more | The seat is removed. If they voted, it stays until the next round |

The room's data is deleted 8 hours after the last person goes away. A Durable Object has only one alarm, so it is set for whichever deadline comes first.

## Data

```ts
type SeatKey = string & Brand<"SeatKey">; // Hash of the secret. Never sent to anyone.
type SeatId = string & Brand<"SeatId">;   // The ID other people see.

interface RoomState {
	schema: 1;
	deck: DeckId;
	metric: MetricId;
	timer: { runningSince: number | null; accumulatedMs: number };
	round: {
		number: number;
		votes: ReadonlyMap<SeatKey, Card>; // People who have not voted are absent.
		revealedAt: number | null;         // Null while voting.
	};
	seats: ReadonlyMap<SeatKey, {
		id: SeatId;
		name: string;
		spectating?: boolean; // Absent means a voter.
		joinedAt: number;
		awaySince: number | null;
	}>;
	idleSince: number | null; // When the last person went away.
}
```

Votes belong to the round, not to the seat. Starting the next round only replaces `round`.

The state is small and always read as a whole, so it is stored as one value. If history is added, finished rounds should go into their own table.

## Messages

The page sends these commands:

```ts
type Command =
	| { t: "hello"; secret: string; name: string; spectating: boolean }
	| { t: "rename"; name: string }
	| { t: "setSpectating"; spectating: boolean }
	| { t: "leave" }
	| { t: "sync" }
	| { t: "vote"; round: number; card: Card | null } // Null takes the vote back.
	| { t: "reveal"; round: number }
	| { t: "nextRound"; round: number }
	| { t: "setDeck"; round: number; deck: DeckId } // Clears the votes and starts a new round.
	| { t: "setMetric"; metric: MetricId }
	| { t: "timer"; action: "pause" | "resume" | "reset" }
	| { t: "react"; emoji: string };
```

The server sends three kinds of message: `state` (the room), `reaction`, and `rejected` (a refused command and the reason).

- The server validates every message it receives.
- The protocol version is checked on connecting. An outdated page reloads. If the server is the older one, the page waits and reconnects. The two can differ for a short time after a deployment.
- Heartbeats are answered automatically, without waking a hibernating room.

## Code layout

```text
src/
├─ shared/   decks, results, limits, message types and validation
├─ worker/
│  ├─ index.ts     the route and the connection limit
│  ├─ room.ts      the Durable Object: connections, storage, and alarms only
│  ├─ rules.ts     the rules of a room, as pure functions independent of Cloudflare
│  └─ address.ts   groups IP addresses for the limits
└─ web/      the Svelte pages
```

`rules.ts` takes the state, a command, and the time, and returns the next state. `room.ts` stores and sends the result. The page and the server share the same files for decks and messages.

## Security and cost

- Anyone with a room's link can join it. Generated room IDs are random and hard to guess.
- The app loads nothing from other services, including fonts and emoji. The content security policy enforces this.
- The app runs on the free plan. Durable Objects allow 100,000 requests a day, and 20 incoming WebSocket messages count as one request. Ten people using a room for an hour should need about 100 requests. This is an estimate, not a measurement.
- Past the free limit, the app stops until the next day in UTC. If people depend on it for work, use the paid plan, which starts at 5 dollars a month.

### Protection against floods

There is no sign-in to limit, so the protection is in layers:

| Layer | Measure | What it stops |
|---|---|---|
| Cloudflare | Automatic DDoS protection | Large attacks |
| WAF | Limits `/api/rooms/` per IP over 10 seconds | Rapid connections from one place, before the Worker runs |
| Worker | Checks the path and room ID, then limits connections | Invalid requests and slower repeated connections |
| Room | Stores nothing until someone gives a name. Creating rooms is limited more strictly than joining | Large numbers of empty rooms |
| Room | Caps people, connections, message length, and message rate | Floods after connecting |

- The WAF limit only works on the custom domain. That is why the production `workers.dev` URL is off. The free plan allows one such rule.
- People in one office share an IP address. The limits per IP leave room for 30 people to reconnect at once.
- The Worker's rate limit is counted per Cloudflare location and is approximate.
- These measures do not fully stop a slow attack from many addresses. On the free plan, the app stops at the daily limit. On the paid plan, set a spending limit for Durable Objects.
- If someone does abuse the app, require Turnstile for creating rooms.

## Response time

Measured from Japan on 2027-01-01, through the Kansai location (KIX):

| Item | Result |
|---|---|
| `ping` round trip, 3 new rooms, 100 pings each | Median 16 to 23 ms, 95th percentile 38 to 55 ms |
| Time until a new room sends its first state | 232 to 326 ms |

The runtime answers `ping` itself, so the round trip does not include the room's own work.

## Known risk

`cloudflare.config.ts` is in open beta. If its format changes, only that file should be affected.
