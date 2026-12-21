export class FlaresolverError extends Error {
	constructor(endpoint: string) {
		super(`Failed to reach the Cloudflare solver at ${endpoint}`);
	}
}
