import { expect, test } from "@playwright/test";

const newRoom = () => `/rooms/e2e-${Math.random().toString(36).slice(2, 8)}`;

test("two people see each other arrive and leave", async ({ browser }) => {
	const room = newRoom();
	const a = await (await browser.newContext()).newPage();
	const b = await (await browser.newContext()).newPage();
	await a.goto(room);
	await expect(a.getByText("1 connected")).toBeVisible();
	await b.goto(room);
	await expect(a.getByText("2 connected")).toBeVisible();
	await b.close();
	await expect(a.getByText("1 connected")).toBeVisible();
});

test("a room link survives a reload", async ({ page }) => {
	await page.goto(newRoom());
	await expect(page.getByText("1 connected")).toBeVisible();
	await page.reload();
	await expect(page.getByText("1 connected")).toBeVisible();
});

test("shows the round trip time", async ({ page }) => {
	await page.goto(newRoom());
	await expect(page.getByTestId("rtt")).toHaveText(/^\d+ ms$/);
});

test("the home page says how to connect", async ({ page }) => {
	await page.goto("/");
	await expect(page.getByText("Open a room URL to connect.")).toBeVisible();
});

test("a room link answers clients that are not browsers, such as link previews", async ({
	request,
}) => {
	const response = await request.get(newRoom());
	expect(response.status()).toBe(200);
	expect(response.headers()["content-type"]).toContain("text/html");
});

test("a quiet room keeps sending heartbeats", async ({ page }) => {
	let pings = 0;
	page.on("websocket", (socket) => {
		if (socket.url().includes("/api/rooms/")) {
			socket.on("framesent", ({ payload }) => {
				pings += payload === "ping" ? 1 : 0;
			});
		}
	});
	await page.clock.install();
	await page.goto(newRoom());
	await expect(page.getByTestId("rtt")).toHaveText(/^\d+ ms$/);
	const measured = pings;
	await page.clock.runFor(61_000);
	await expect.poll(() => pings).toBe(measured + 2);
	await expect(page.getByText("1 connected")).toBeVisible();
});
