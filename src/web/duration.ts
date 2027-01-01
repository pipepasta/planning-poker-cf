import type { Timer } from "../shared/protocol.ts";

export const elapsedMs = ({ runningSince, accumulatedMs }: Timer, now: number): number =>
	accumulatedMs + (runningSince === null ? 0 : Math.max(0, now - runningSince));

/** Minutes and seconds, with hours only once there are any. */
export const formatDuration = (ms: number): string => {
	const seconds = Math.floor(ms / 1000);
	const parts = [Math.floor(seconds / 60) % 60, seconds % 60];
	const hours = Math.floor(seconds / 3600);
	return [...(hours > 0 ? [hours] : []), ...parts]
		.map((part) => String(part).padStart(2, "0"))
		.join(":");
};
