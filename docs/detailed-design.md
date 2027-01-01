# Detailed design

This document builds on the [technology choices and architecture](architecture.md).

## Files

```text
src/
├─ shared/
│  ├─ deck.ts             the decks
│  ├─ results.ts          Average, Mode, Scrum, extremes, and consensus
│  ├─ limits.ts           limits on length, people, connections, and time
│  └─ protocol.ts         message types and validation, protocol version, close codes
├─ worker/
│  ├─ index.ts            the route, room ID check, and connection limit
│  ├─ room.ts             the Durable Object
│  ├─ rules.ts            the rules of a room, as pure functions
│  └─ address.ts          groups IP addresses for the limits
└─ web/
   ├─ App.svelte          picks the screen and applies the theme
   ├─ route.svelte.ts     reads and changes the URL
   ├─ identity.svelte.ts  stores the secret, name, theme, and role
   ├─ connection.ts       connects and reconnects, independent of Svelte
   ├─ room.svelte.ts      the room state that the screens read
   ├─ reveal.svelte.ts    the sequence of the reveal
   ├─ fly.ts, confetti.ts the card's flight and the celebration
   ├─ screens/            Home, Welcome, Room, Notice
   └─ parts/              the pieces that screens are made of
```

`shared` imports nothing from the other two. `worker` and `web` do not import each other.

## Rules of a room

`rules.ts` exports the functions below. None of them changes its arguments, and the current time is always an argument. When nothing changes, they return the very state they were given, so a caller can compare the two to decide whether to store anything.

```ts
type Outcome =
	| { ok: true; state: RoomState }
	| { ok: false; reason: "room_full" | "invalid_card" };

createRoom(now): RoomState
join(state, key, { id, name, spectating }, now): Outcome
apply(state, key, command, now): Outcome
settle(state, online, now): RoomState | null   // Null means delete the room.
nextDeadline(state, now): number | null
view(state, key): Snapshot | null              // Null without a seat.
```

`RoomState` is defined in the [architecture](architecture.md#data).

### What each command does

| Command | Result |
|---|---|
| `vote` | Places the person's vote. They can still change it after the reveal. `null` takes the vote back, but only before the reveal, so the result does not lose a vote. Does nothing for a spectator |
| `reveal` | Reveals the cards. Does nothing if they are already revealed |
| `nextRound` | Adds one to the round number, clears the votes, and starts the timer from zero |
| `setDeck` | Changes the deck and does what `nextRound` does. Does nothing for the current deck. If the new deck cannot show the current result, switches to Scrum |
| `setMetric` | Changes the result shown and keeps the votes. Does nothing if the deck cannot show it |
| `timer` | Pauses, resumes, or resets. Pausing a paused timer or resuming a running one does nothing |
| `rename` | Changes the name |
| `setSpectating` | Changes the role between voter and spectator, and removes the person's vote. Does nothing if they already have the role |
| `leave` | Removes the seat and the vote. Sent when someone leaves the room's page within the app |

A command whose `round` is not the current one returns the state unchanged. It is not an error. The sender still receives the latest state, so their page catches up.

### `settle`: match connections and time

`settle` runs once after every event. Running it twice gives the same result. It works in this order:

1. Record `awaySince` on seats without a connection, and clear it on seats with one.
2. Remove seats that have been away for 10 minutes. A seat with a vote in the current round stays until the next round, so a revealed result does not change by itself.
3. Return `null` if everyone has been away for 8 hours.
4. Reveal the cards if all of these are true:
   - They are not revealed yet.
   - At least one person is connected.
   - There are at least two votes.
   - Every voter who is connected, or has been away for less than 15 seconds, has voted.

### `nextDeadline`: when something next happens

`nextDeadline` tries each possible time with `settle`, earliest first, and returns the first one that changes the state. This avoids writing the conditions twice. It returns `null` if nothing is coming.

### Results

- **Average:** The mean of the numeric cards, with one decimal place when it is not whole. Not available for the T-shirt deck.
- **Mode:** The most common card. Ties are all listed.
- **Scrum:** With one distinct card, that card. With two or three distinct cards that are neighbors in the deck, the second smallest. Otherwise `discuss`.
- **Extremes:** The lowest and highest cards played, in the order of the deck and without Skip. There are none when all the cards are the same.
- **Consensus:** At least two votes, all for the same card, and no Skip. People who have not voted do not count.

Without any votes to count, the result is `-`. The page calculates the result. The server only stores which one to show.

## Durable Object

### Handling events

Commands, disconnects, and alarms all go through `commit`. The exceptions are reactions, which are only passed on, and refused commands.

```text
message → validate → join / apply → commit
disconnect ───────────────────────→ commit
alarm ────────────────────────────→ commit

commit:
  1. Settle, taking who is online from the open WebSockets.
  2. If the result is null, delete all data and stop.
  3. Store the state if it changed.
  4. Set the alarm if the next deadline changed.
  5. If the state changed, send each named connection its own view.
     Otherwise, send the state only to the person who sent the command.
```

When there is no deadline, an alarm up to 8 hours away is kept anyway. A failure can cut every connection at once without reporting it, and the room would otherwise never be deleted.

`commit` must not await anything before its writes and sends. Other events could otherwise run in between.

A Durable Object is rebuilt after hibernation or a restart. Its constructor loads the stored state and sets up the automatic heartbeat answer. Anything held only in memory must be safe to lose.

### Data on each connection

`serializeAttachment` stores the following, and it survives hibernation:

```ts
interface Attachment {
	key: SeatKey | null; // Null until the person says hello.
	address: string;     // The network they connect from, for the limits.
	seenAt: number;      // When the last message arrived.
}
```

These connections do not count as online:

- Connections that have not said hello.
- Connections that have been silent for 150 seconds, counted from the last heartbeat or `seenAt`, whichever is later.

150 seconds allows for background tabs, whose timers may run only once a minute.

One person with several tabs has several connections to one seat. They are online while any of them is.

### Joining

1. The page sends `hello`.
2. The server hashes the secret with SHA-256 and looks for the seat.
3. If the room does not exist, the server checks the limit on new rooms and creates it.
4. The person gets their seat back, or a new one with a random public ID and the role from `hello`. A returning person keeps the role of their seat.

A connection belongs to one person. Saying hello as someone else closes it as a bad message.

When a room runs out of connections, it closes those that have not said hello for 10 seconds and those that have been silent for 150 seconds.

Hashing and rate limiting both wait, and the room can change in the meantime. The state is therefore read only after both are done.

## Protocol

### Connecting

The page opens a WebSocket to `GET /api/rooms/:id/ws?v=3`. `v` is the protocol version, which the room checks.

A room ID is normalized to NFC and must match `^[\p{L}\p{N}_-]{1,12}$`. Generated IDs have 8 characters from a set of 32 that leaves out look-alikes. That gives about a trillion possibilities.

### From the page

The [architecture](architecture.md#messages) lists the commands. `sync` asks for the latest state. The page sends it when its tab becomes visible. The automatic answer to `ping` does not wake the room, so only `sync` can clear a person's away mark.

### From the server

```ts
type ServerMessage =
	| { t: "state"; now: number; room: Snapshot }
	| { t: "reaction"; id: string; from: SeatId; emoji: string }
	| { t: "rejected"; reason: "invalid_card" };

interface Snapshot {
	deck: DeckId;
	metric: MetricId;
	timer: { runningSince: number | null; accumulatedMs: number };
	round: { number: number; revealed: boolean };
	me: SeatId;
	seats: {
		id: SeatId;
		name: string;
		away: boolean;
		spectating: boolean;
		voted: boolean;
		card?: Card; // After the reveal, or on the recipient's own seat.
	}[];
}
```

### Close codes

A browser hides the details of an HTTP error during connection. When the page needs to know the reason, the server accepts the connection and then closes it with a code.

| Code | Meaning | What the page does |
|---|---|---|
| 4000 | The page is outdated | Reloads once. If that does not help, asks the person to reload |
| 4001 | The server is outdated | Waits and reconnects |
| 4002 | Bad message | Shows an error and stops |
| 4003 | The room is full | Says so and stops |
| 4004 | Closed while silent, to make space | Waits and reconnects |
| 4029 | Too many messages or new rooms | Reconnects after 30 seconds |

### Limits

| Item | Value |
|---|---|
| Name | 1 to 24 characters as people see them, at least one of them visible |
| Seats in a room | 30, including spectators |
| Connections to a room | 100, or 200 including those still closing. 60 from one IP address. Beyond that, the room counts as full |
| Message length | 1,024 characters |
| Messages on one connection | 20 at once, then 5 a second |
| Connections per IP address, in the Worker | 120 in 60 seconds |
| New rooms per IP address | 30 in 60 seconds |
| `/api/rooms/` per IP address, in the WAF | 100 in 10 seconds |

The connection limits leave room for 30 people in one office to reconnect several times. Message rates are counted in memory. In the Worker and the room, IPv6 addresses with the same first 64 bits count as one address.

## Connection in the page

`connection.ts` is in one of these states:

```text
connecting → open → waiting → connecting …
                 └→ stopped (4000, 4002, 4003)
```

- **Reconnecting:** The longest wait starts at 0.5 seconds and doubles up to 15 seconds. The actual wait is a random time up to that. There is no limit on attempts.
- **Reconnecting at once:** Happens when the tab becomes visible, the network returns, or the person presses **Try now**.
- **Heartbeat:** Sends `ping` every 30 seconds. Without an answer in 10 seconds, the connection counts as lost.
- **Becoming visible:** Sends `sync` instead of `ping`, and reconnects without an answer in 5 seconds.
- **Connecting:** Starts over if the room's state does not arrive in 10 seconds.
- **Commands while disconnected:** Dropped, not queued. A vote that arrives late would confuse people.

### Showing a vote early

A chosen card is shown before the server answers. The page keeps `pending = { round, card }`, where a `null` card takes the vote back, and clears it when one of these happens:

- The person's own seat shows the same card, or none when the vote is taken back.
- The cards are revealed before the vote is taken back. The vote then stays.
- The round number changes.
- The server sends `rejected`, or the connection is lost.

### Clock difference

Each `state` message gives the difference between the server's clock and the local one. The timer uses it and updates every second.

## Screens

| Screen | Content |
|---|---|
| Home | A field for a room ID, **Deal a new table**, and settings |
| Welcome | The room ID and a field for a name. Entering a name joins the room |
| Room | Header, result, participants, buttons, hand, and reactions |
| Notice | Why the room cannot be shown, with a link to the home page |

The design has a pale background with white panels, five themes, and a hand of cards in a fan. The height of the result panel never changes, and the header wraps on narrow screens. No page scrolls sideways between 320 and 1440 pixels.

The screen responds to the room's state:

- **Reveal cards** is the highlighted button while voting, and **Next round** after the reveal. They never change places.
- Once the result is shown, the seats with the lowest and highest cards are marked **Low** and **High**. Those people usually explain their votes first.
- **Reveal cards** is disabled until someone votes.
- Spectators are listed by name below the cards, and the vote count leaves them out.
- A spectator sees a **Start voting** button in place of the hand. A voter can become a spectator in the settings.
- Pressing the chosen card again takes back the vote until the reveal. The second click of a double click does nothing.
- Someone alone in a room sees an invitation button.
- The seat of someone away fades after 5 seconds, so a brief drop does not flicker.

### Motion

| Moment | Motion | Length |
|---|---|---|
| Joining or changing the deck | The hand opens into a fan from the center | 400 ms, plus a small delay per card |
| Voting | A copy of the card flies from the hand to the person's seat | 350 ms |
| Someone else's vote | The card at their seat pops in | 200 ms |
| Reveal | Cards turn in seat order, then the result appears | At most 1.2 seconds |
| Consensus | The seats hop one by one, with confetti in the theme's colors | About 2 seconds |
| Next round | The cards turn back, keeping their number until they are face down | 500 ms |
| Reaction | The emoji floats up, and the sender's seat shakes | 2.5 seconds |

`reveal.svelte.ts` takes the reveal through `hidden → flipping → shown`:

- It starts at `flipping` only for people who were watching the vote. Anyone who joins late, reloads, or missed the reveal while disconnected goes straight to `shown`.
- Each card waits `min(70 ms, 600 ms ÷ voters)` longer than the one before, so a large room takes no longer.
- If the next round starts during the reveal, the rest is skipped.
- Reaching consensus by changing a vote after the reveal is celebrated too.

With `prefers-reduced-motion`, nothing flies, turns, or falls. The content only changes.

### Accessibility

- The arrow keys move through the hand. Enter or Space picks a card, or takes back the chosen one.
- The result is announced through `aria-live="polite"`.
- Each seat has one description: the name, whether they have voted, their card after the reveal, whether it is the lowest or highest, and whether they are away.

## Stored in the browser

| Key | Content |
|---|---|
| `poker.secret` | 128 random bits |
| `poker.name` | The name |
| `poker.theme` | The theme |
| `poker.spectating` | The role for a new seat, `yes` for a spectator. Without it, a voter |

If the browser blocks storage, these live in memory until the tab is closed.

A small script applies the theme before the first paint. It is a separate file because the content security policy blocks inline scripts.

## Content security policy

`public/_headers` sets the policy. Only the app's own origin is allowed, with two exceptions:

- `style-src 'unsafe-inline'`, because `emoji-picker-element` creates a `<style>` element. Scripts do not get this exception.
- `img-src data:`, for small images embedded in CSS.

Search engines are told not to list room pages. A referrer policy keeps room URLs from reaching other sites.

Only the English file of `emoji-picker-element-data` is included in the static assets. The emoji picker loads when it is opened.

## Logs

Workers Logs records the creation and deletion of rooms, close codes, and exceptions. The app does not log names, secrets, seat keys, or cards.

## Tests

| What | How | What is checked |
|---|---|---|
| `rules.ts`, `results.ts`, `protocol.ts` | Vitest | The tables above, and the exact moments when something changes |
| `rules.ts`, `address.ts` | Property tests with fast-check | The properties below, and the different spellings of IPv6 addresses |
| `room.ts` | `@cloudflare/vitest-plugin` | Hibernation, disconnects, alarms, full rooms, floods, and old versions |
| `connection.ts`, `room.svelte.ts`, `reveal.svelte.ts` | A fake WebSocket and clock | Reconnecting, heartbeats, early votes, and the order of the reveal |
| The whole app | Playwright with two browsers | Joining, voting, revealing, the next round, settings, and returning after a reload |
| Layout | Playwright | No sideways scrolling at six widths from 320 to 1440 pixels |
| Security headers | Playwright | Every feature works under the content security policy |

After any sequence of events, these must hold:

- Before the reveal, what others voted makes no difference to what a person sees.
- Seat keys never appear in what is sent.
- Every vote belongs to the seat of a voter.
- The deck can show the chosen result.
- Running `settle` twice gives the same result.
- Nothing changes before `nextDeadline`, and something always changes at that time.
- A room with nobody in it always has a deadline.
- An automatic reveal has at least two votes and someone to see it, and nobody it should have waited for.
