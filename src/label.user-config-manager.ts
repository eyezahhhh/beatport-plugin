import {
	ConfigNode,
	UserConfigManager,
	UserConfigManagerApiContext,
} from "@pipe-bomb/plugin-sdk";
import { BeatportApi, BeatportLabel } from "./cache/beatport.api.js";

export class LabelUserConfigManager implements UserConfigManager {
	private ctx: UserConfigManagerApiContext | null = null;

	constructor(private readonly beatport: BeatportApi) {}

	enable(ctx: UserConfigManagerApiContext): void | Promise<void> {
		this.ctx = ctx;
	}

	canUserAccess(_userUuid: string): boolean {
		return true;
	}

	async getLabelIds(userUuid: string) {
		if (!this.ctx) {
			throw new Error("Config manager is not enabled");
		}
		const values = await this.ctx?.getValue(
			userUuid,
			"label-ids",
			"string",
			true,
		);
		return values ?? [];
	}

	async getConfigOptions(userUuid: string): Promise<ConfigNode | null> {
		if (!this.ctx) {
			return null;
		}

		const labelIdStrings =
			(await this.ctx.getValue(userUuid, "label-ids", "string", true)) ?? [];

		const labelIds = labelIdStrings.map(Number).filter(Number.isInteger);

		const labelPromises = labelIds.map((id) => this.beatport.getLabel(id));
		const results = await Promise.allSettled(labelPromises);
		const labels = new Map<string, BeatportLabel>();
		for (const result of results) {
			if (result.status == "fulfilled") {
				labels.set(result.value.id.toString(), result.value);
			}
		}

		return {
			type: "section",
			children: [
				{
					type: "heading",
					size: "sm",
					content: "Followed labels",
				},
				{
					type: "paragraph",
					content:
						"New releases from record labels you follow will be added to your library.",
				},
				{
					type: "section",
					children: labelIdStrings.map((id) => {
						const label = labels.get(id);
						if (label) {
							return this.createLabelSection(label, true);
						}
						return {
							type: "section",
							background: "surface",
							horizontal: true,
							children: [
								{
									type: "button",
									id: `label.${id}.remove`,
									content: "Remove",
								},
								{
									type: "section",
									children: [
										{
											type: "markdown",
											content: `\`${id}\``,
										},
										{
											type: "markdown",
											content: "Unknown Label",
										},
									],
								},
							],
						};
					}),
				},
				{
					type: "search",
					id: "new-label",
					name: "Search for a new record label",
					results: null,
					value: "",
					placeholder: "Monstercat",
				},
			],
		};
	}

	async update(
		userUuid: string,
		_values: Record<string, any>,
	): Promise<ConfigNode | null> {
		return this.getConfigOptions(userUuid);
	}

	private createLabelSection(
		label: BeatportLabel,
		included: boolean,
	): ConfigNode {
		return {
			type: "section",
			background: "surface",
			horizontal: true,
			children: [
				{
					type: "button",
					id: `label.${label.id}.${included ? "remove" : "add"}`,
					content: included ? "Remove" : "Add",
				},
				{
					type: "section",
					children: [
						{
							type: "markdown",
							content: `\`${label.id}\``,
						},
						{
							type: "markdown",
							content: label?.name ?? "Unknown Label",
						},
					],
				},
			],
		};
	}

	async search(userId: string, id: string, query: string): Promise<ConfigNode> {
		if (id == "new-label") {
			const labels = await this.beatport.searchLabels(query, {
				maxPages: 1,
			});

			const labelIds = await this.getLabelIds(userId);

			if (!labels.length) {
				return {
					type: "markdown",
					content:
						"No labels matched your query. Browse labels on [Beatport.com](https://www.beatport.com)",
				};
			}

			return {
				type: "section",
				children: labels.map((label) =>
					this.createLabelSection(
						label,
						labelIds.includes(label.id.toString()),
					),
				),
			};
		}

		throw new Error("Unknown ID");
	}

	async onButtonPress(userId: string, id: string): Promise<ConfigNode | null> {
		if (!this.ctx) {
			throw new Error("Config not enabled");
		}

		const parts = id.split(".");
		if (
			parts.length == 3 &&
			parts[0] == "label" &&
			(parts[2] == "add" || parts[2] == "remove")
		) {
			const labelString = parts[1];
			const labelId = Number(labelString);
			const labelIds = await this.getLabelIds(userId);

			if (Number.isInteger(labelId) || parts[2] == "remove") {
				if (parts[2] == "add" && !labelIds.includes(labelId.toString())) {
					await this.ctx.setValue(userId, "label-ids", "string", [
						...labelIds,
						labelId.toString(),
					]);
				}
				if (parts[2] == "remove" && labelIds.includes(labelString!)) {
					const remaining = labelIds.filter((id) => id != labelString);
					if (!remaining.length) {
						await this.ctx.delete(userId, "label-ids");
					} else {
						await this.ctx.setValue(userId, "label-ids", "string", remaining);
					}
				}
			}
		}

		return this.getConfigOptions(userId);
	}
}
