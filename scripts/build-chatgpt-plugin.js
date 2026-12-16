#!/usr/bin/env node

const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { findPrivateExampleMentions } = require("./knowledge-config");

const projectRoot = path.resolve(__dirname, "..");
const pluginSource = path.join(projectRoot, "chatgpt-plugin");
const outRoot = path.join(pluginSource, "dist");
const pluginOut = path.join(outRoot, "lumia-stream");
const zipPath = path.join(outRoot, "lumia-stream-chatgpt-plugin.zip");
const lumiaTypesDist = path.dirname(require.resolve("@lumiastream/lumia-types/package.json"));

const skills = [
	{
		name: "lumia-custom-overlays",
		description:
			"Create, update and debug Lumia Stream Custom Overlays (HTML, CSS, JS, Configs and Data tabs). Use when someone asks for a Lumia overlay, widget, alert box, goal bar, chat box or any overlay code for Lumia Stream.",
		docsDir: path.join(lumiaTypesDist, "dist", "custom-overlays"),
		instructions: "gpt-instructions.md",
	},
	{
		name: "lumia-custom-code",
		description:
			"Write and debug Lumia Stream Custom JavaScript for commands and alerts (the Custom Javascript tab). Use when someone asks for Lumia custom code, a command script, done(), actions([...]) or Lumia helper functions like chatbot, setVariable or addLoyaltyPoints.",
		docsDir: path.join(lumiaTypesDist, "dist", "custom-code"),
		instructions: "gpt-instructions.md",
	},
	{
		name: "lumia-plugin-builder",
		description:
			"Plan, build, validate and package Lumia Stream plugins (manifest.json, main.js, .lumiaplugin). Use when someone asks to make or fix a Lumia Stream plugin, write a Lumia plugin manifest, or use the Lumia Plugin SDK.",
		docsDir: path.join(projectRoot, "gpt-knowledge", "lumia-plugin-sdk-docs"),
		instructions: path.join(projectRoot, "gpt-knowledge", "gpt-instructions"),
	},
];

const CODE_FENCE = "`".repeat(4);
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function listFiles(dir) {
	return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		if (entry.name.startsWith(".") || entry.name === "_category_.json") return [];
		const file = path.join(dir, entry.name);
		return entry.isDirectory() ? listFiles(file) : [file];
	});
}

fs.rmSync(outRoot, { recursive: true, force: true });
fs.mkdirSync(pluginOut, { recursive: true });

const { version } = JSON.parse(fs.readFileSync(path.join(projectRoot, "package.json"), "utf8"));
const manifest = JSON.parse(fs.readFileSync(path.join(pluginSource, "plugin.json"), "utf8"));
fs.writeFileSync(path.join(pluginOut, "plugin.json"), `${JSON.stringify({ ...manifest, version }, null, "\t")}\n`);
fs.cpSync(path.join(pluginSource, "assets"), path.join(pluginOut, "assets"), { recursive: true });

for (const skill of skills) {
	const instructionsPath = path.resolve(skill.docsDir, skill.instructions);
	const skillDir = path.join(pluginOut, "skills", skill.name);
	const sources = listFiles(skill.docsDir)
		.filter((file) => file !== instructionsPath)
		.map((file) => path.relative(skill.docsDir, file))
		.sort();
	// ChatGPT's skill reader fails on any reference that is not Markdown ("failed to read skill resource").
	const renamed = sources.filter((file) => !file.endsWith(".md"));
	const useShippedNames = (text) =>
		renamed.reduce((result, file) => result.replace(new RegExp(`${escapeRegExp(file)}(?!\\.md)`, "g"), `${file}.md`), text);
	const references = sources.map((file) => (renamed.includes(file) ? `${file}.md` : file));

	for (const file of sources) {
		const source = fs.readFileSync(path.join(skill.docsDir, file), "utf8");
		const mentions = findPrivateExampleMentions(source);
		if (mentions.length) {
			throw new Error(`${skill.name}/${file} mentions private examples: ${mentions.join(", ")}`);
		}
		const isRenamed = renamed.includes(file);
		const content = isRenamed ? `# ${file}\n\n${CODE_FENCE}ts\n${source.trim()}\n${CODE_FENCE}\n` : useShippedNames(source);
		const target = path.join(skillDir, "references", isRenamed ? `${file}.md` : file);
		fs.mkdirSync(path.dirname(target), { recursive: true });
		fs.writeFileSync(target, content);
	}

	const body = useShippedNames(fs.readFileSync(instructionsPath, "utf8").trim());
	const referenceList = references.map((file) => `- [${file}](./references/${file})`).join("\n");
	const skillMd = [
		"---",
		`name: ${skill.name}`,
		`description: ${JSON.stringify(skill.description)}`,
		"---",
		"",
		body,
		"",
		"## Reference files",
		"",
		"The files named above live in `references/`. Read the relevant ones before answering.",
		"",
		referenceList,
		"",
	].join("\n");
	fs.writeFileSync(path.join(skillDir, "SKILL.md"), skillMd);
}

execFileSync("zip", ["-qr", zipPath, "."], { cwd: pluginOut });
console.log(`ChatGPT plugin v${version} written to ${path.relative(projectRoot, zipPath)}`);
