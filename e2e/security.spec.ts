import { expect, test } from "@playwright/test";

const newRoom = () => `/rooms/e2e-${Math.random().toString(36).slice(2, 8)}`;

test("every feature works under the content security policy", async ({ page, browser }) => {
	const blocked: Array<string> = [];
	page.on("console", (message) => {
		if (message.text().includes("Content Security Policy")) {
			blocked.push(message.text());
		}
	});
	const room = newRoom();
	const response = await page.goto(room);
	expect(response?.headers()["content-security-policy"]).toContain("default-src 'self'");
	await page.getByLabel("Your name").fill("Ann");
	await page.getByRole("button", { name: "Join", exact: true }).click();

	const other = await (await browser.newContext()).newPage();
	await other.goto(room);
	await other.getByLabel("Your name").fill("Bob");
	await other.getByRole("button", { name: "Join", exact: true }).click();
	await page.getByRole("button", { name: "5", exact: true }).click();
	await other.getByRole("button", { name: "5", exact: true }).click();
	await expect(page.getByText("Consensus!")).toBeVisible();
	await expect(page.locator("canvas")).toBeAttached();

	await page.getByRole("button", { name: "More emoji" }).click();
	await page.getByRole("combobox").fill("pizza");
	await page.getByRole("option", { name: /pizza/ }).click();
	await expect(page.getByText("🍕")).toBeVisible();
	expect(blocked).toEqual([]);
});

test("pages cannot be framed, and room links stay out of search and referrers", async ({
	request,
}) => {
	const headers = (await request.get(newRoom())).headers();
	expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
	expect(headers["referrer-policy"]).toBe("same-origin");
	expect(headers["x-content-type-options"]).toBe("nosniff");
	expect(headers["x-robots-tag"]).toBe("noindex");
});

test("search engines may list the home page", async ({ request, baseURL }) => {
	test.skip(baseURL?.includes("-planning-poker-cf.") === true, "Cloudflare hides every preview");
	expect((await request.get("/")).headers()["x-robots-tag"]).toBeUndefined();
});

test("hashed files are cached for good, and the page itself is not", async ({ page }) => {
	const script = page.waitForResponse(/\/assets\/index-.*\.js$/);
	const document = await page.goto("/");
	expect((await script).headers()["cache-control"]).toContain("immutable");
	expect(document?.headers()["cache-control"]).not.toContain("immutable");
});

test("old sign-in links lead home", async ({ page }) => {
	await page.goto("/login?next=%2Frooms%2Fabc");
	await expect(page.getByRole("heading", { name: "Join a table" })).toBeVisible();
});
