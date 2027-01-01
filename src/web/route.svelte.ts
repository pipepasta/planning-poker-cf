import type { RoomId } from "../shared/protocol.ts";
import { parseRoomId } from "../shared/protocol.ts";

export type Route =
	| { readonly page: "home" }
	| { readonly page: "not-found" }
	| { readonly page: "room"; readonly roomId: RoomId };

export const parseRoute = (pathname: string): Route => {
	if (pathname === "/") {
		return { page: "home" };
	}
	const segment = /^\/rooms\/([^/]+)\/?$/.exec(pathname)?.[1];
	try {
		const roomId = parseRoomId(decodeURIComponent(segment ?? ""));
		return roomId === null ? { page: "not-found" } : { page: "room", roomId };
	} catch {
		return { page: "not-found" };
	}
};

export const roomPath = (roomId: RoomId): string => `/rooms/${encodeURIComponent(roomId)}`;

class Router {
	route: Route = $state.raw(parseRoute(location.pathname));

	constructor() {
		addEventListener("popstate", () => this.#read());
	}

	go(path: string): void {
		history.pushState(null, "", path);
		this.#read();
	}

	#read(): void {
		this.route = parseRoute(location.pathname);
	}
}

let router: Router | undefined;
export const getRouter = (): Router => (router ??= new Router());

/** Handles plain clicks on a link, leaving new tabs and downloads to the browser. */
export const followInPage = (event: MouseEvent, path: string): void => {
	if (event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
		event.preventDefault();
		getRouter().go(path);
	}
};
