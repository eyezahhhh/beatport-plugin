import {
	ConfigManager,
	ConfigManagerApiContext,
	ConfigNode,
	SectionConfigNode,
} from "@pipe-bomb/plugin-sdk";
import { BeatportApi, BeatportGenre } from "./cache/beatport.api.js";
import { FlaresolverError } from "./flaresolver.error.js";

export class BeatportConfigManager implements ConfigManager {
	private api!: ConfigManagerApiContext;

	private solverUrl: string | null = null;
	private genreIds: string | null = null;

	constructor(private readonly beatport: BeatportApi) {}

	async enable(configManagerApiContext: ConfigManagerApiContext) {
		this.api = configManagerApiContext;

		const solverUrl = await this.api.getValue("solverurl", "string", false);
		this.solverUrl = solverUrl?.trim() || null;

		const genreIds = await this.api.getValue("genreids", "string", false);
		this.genreIds = genreIds?.trim() || null;
	}

	getSolverUrl() {
		return this.solverUrl;
	}

	getGenreIds(): number[] {
		if (!this.genreIds) {
			return [];
		}

		const seen = new Set<number>();
		for (const value of this.genreIds.split(",")) {
			const id = Number(value.trim());
			if (Number.isInteger(id) && id > 0) {
				seen.add(id);
			}
		}

		return [...seen];
	}

	async getConfigOptions(): Promise<ConfigNode> {
		try {
			const allGenres = await this.beatport.getGenres();
			const genreIds = this.getGenreIds();

			const enabledChartGenres = allGenres.filter((genre) =>
				genreIds.includes(genre.id),
			);

			return {
				type: "section",
				children: [
					{
						type: "heading",
						size: "sm",
						content: "Charts",
					},
					{
						type: "section",
						children: enabledChartGenres.map((genre) =>
							this.createGenreSection(genre),
						),
					},
					{
						type: "search",
						id: "genreSearch",
						name: "Add a new genre",
						value: "",
						placeholder: "House",
						results: null,
					},
					{
						type: "heading",
						size: "sm",
						content: "Cloudflare",
					},
					{
						type: "paragraph",
						content:
							"Beatport is protected by Cloudflare. A running FlareSolverr or Byparr instance is required to obtain the anonymous session token used to talk to Beatport's API.",
					},
					{
						type: "text",
						id: "solverurl",
						placeholder: "http://localhost:8191",
						value: this.solverUrl ?? "",
						name: "Solver URL",
					},
				],
			};
		} catch (e) {
			if (e instanceof FlaresolverError) {
				return {
					type: "section",
					children: [
						{
							type: "heading",
							size: "sm",
							content: "Cloudflare",
						},
						{
							type: "section",
							background: "error",
							children: [
								{
									type: "markdown",
									content:
										"Unable to connect to a Cloudflare solver. Plugin is effectively disabled",
								},
							],
						},
						{
							type: "paragraph",
							content:
								"Beatport is protected by Cloudflare. A running FlareSolverr or Byparr instance is required to obtain the anonymous session token used to talk to Beatport's API.",
						},
						{
							type: "text",
							id: "solverurl",
							placeholder: "http://localhost:8191",
							value: this.solverUrl ?? "",
							name: "Solver URL",
						},
					],
				};
			}
			throw e;
		}
	}

	async update(values: Record<string, any>): Promise<ConfigNode> {
		const { solverurl } = values;

		if (typeof solverurl == "string") {
			if (solverurl.trim()) {
				this.solverUrl = solverurl.trim();
				await this.api.setValue("solverurl", "string", this.solverUrl);
			} else {
				this.solverUrl = null;
				await this.api.delete("solverurl");
			}
		}

		return this.getConfigOptions();
	}

	private createGenreSection(genre: BeatportGenre): SectionConfigNode {
		const included = this.getGenreIds().includes(genre.id);

		return {
			type: "section",
			background: "surface",
			horizontal: true,
			children: [
				{
					type: "button",
					id: `genre.${genre.id}.${included ? "remove" : "add"}`,
					content: included ? "Remove" : "Add",
				},
				{
					type: "markdown",
					content: genre.name,
				},
			],
		};
	}

	async search(id: string, query: string): Promise<ConfigNode> {
		if (id == "genreSearch") {
			query = query.toLowerCase();

			const allGenres = await this.beatport.getGenres();

			const genres = allGenres.filter(
				(genre) =>
					genre.name.toLowerCase().includes(query) ||
					genre.slug.toLowerCase().includes(query) ||
					genre.id.toString().includes(query),
			);

			if (!genres.length) {
				return {
					type: "markdown",
					content:
						"No genres matched your query. Browse genres on [Beatport.com](https://www.beatport.com)",
				};
			}

			return {
				type: "section",
				children: genres.map((genre) => this.createGenreSection(genre)),
			};
		}

		throw new Error("Unknown ID");
	}

	async onButtonPress(id: string): Promise<ConfigNode> {
		const parts = id.split(".");
		if (
			parts.length == 3 &&
			parts[0] == "genre" &&
			(parts[2] == "add" || parts[2] == "remove")
		) {
			const genreString = parts[1];
			const genreId = Number(genreString);
			const genreIds = this.getGenreIds();

			if (Number.isInteger(genreId)) {
				if (parts[2] == "add" && !genreIds.includes(genreId)) {
					const listString = [...genreIds, genreId].join(",");
					await this.api.setValue("genreids", "string", listString);
					this.genreIds = listString;
				}
				if (parts[2] == "remove" && genreIds.includes(genreId)) {
					const remaining = genreIds.filter((id) => id != genreId);
					if (remaining.length) {
						const listString = remaining.join(",");
						await this.api.setValue("genreids", "string", listString);
						this.genreIds = listString;
					} else {
						await this.api.delete("genreids");
						this.genreIds = null;
					}
				}
			}
		}

		return this.getConfigOptions();
	}
}
