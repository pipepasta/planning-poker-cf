const IPV4_MAPPED = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i;

const groupsOf = (part: string) => (part === "" ? [] : part.split(":"));

/** One person can switch freely between the addresses of an IPv6 /64, so count it as one. */
export const networkOf = (address: string): string => {
	const ipv4 = IPV4_MAPPED.exec(address)?.[1];
	if (ipv4 !== undefined || !address.includes(":")) {
		return ipv4 ?? address;
	}
	const [head = "", tail] = address.split("::");
	const start = groupsOf(head);
	const end = groupsOf(tail ?? "");
	const zeros = Array.from({ length: Math.max(0, 8 - start.length - end.length) }, () => "0");
	return [...start, ...zeros, ...end]
		.slice(0, 4)
		.map((group) => Number.parseInt(group, 16).toString(16))
		.join(":");
};

export const networkOfRequest = (request: Request): string =>
	networkOf(request.headers.get("CF-Connecting-IP") ?? "unknown");
