#!/usr/bin/env node

const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { findPrivateExampleMentions } = require("./knowledge-config");

const projectRoot = path.resolve(__dirname, "..");
const pluginSource = path.join(projectRoot, "chatgpt-plugin");
const outRoot = path.join(pluginSource, "dist");
const pluginOut = path.join(outRoot, "lumia-plugin-builder");
const zipPath = path.join(outRoot, "lumia-plugin-builder-chatgpt-plugin.zip");
const knowledgeDir = path.join(projectRoot, "gpt-knowledge", "lumia-plugin-sdk-docs");
const instructionsPath = path.join(projectRoot, "gpt-knowledge", "gpt-instructions");
const skillName = "lumia-plugin-builder";
const skillDescription =
	"Plan, build, validate and package Lumia Stream plugins (manifest.json, main.js, .lumiaplugin). Use when someone asks to make or fix a Lumia Stream plugin, write a Lumia plugin manifest, or use the Lumia Plugin SDK.";

fs.rmSync(outRoot, { recursive: true, force: true });
const skillDir = path.join(pluginOut, "skills", skillName);
const referencesDir = path.join(skillDir, "references");
fs.mkdirSync(referencesDir, { recursive: true });

const { version } = JSON.parse(fs.readFileSync(path.join(projectRoot, "package.json"), "utf8"));
const manifest = JSON.parse(fs.readFileSync(path.join(pluginSource, "plugin.json"), "utf8"));
fs.writeFileSync(path.join(pluginOut, "plugin.json"), `${JSON.stringify({ ...manifest, version }, null, "\t")}\n`);
fs.cpSync(path.join(pluginSource, "assets"), path.join(pluginOut, "assets"), { recursive: true });

const references = fs
	.readdirSync(knowledgeDir)
	.filter((file) => !file.startsWith("."))
	.sort();

for (const file of references) {
	const content = fs.readFileSync(path.join(knowledgeDir, file), "utf8");
	const mentions = findPrivateExampleMentions(content);
	if (mentions.length) {
		throw new Error(`${file} mentions private examples: ${mentions.join(", ")}`);
	}
	fs.writeFileSync(path.join(referencesDir, file), content);
}

const body = fs.readFileSync(instructionsPath, "utf8").trim();
const referenceList = references.map((file) => `- [${file}](./references/${file})`).join("\n");
const skillMd = [
	"---",
	`name: ${skillName}`,
	`description: ${JSON.stringify(skillDescription)}`,
	"---",
	"",
	body,
	"",
	"## Reference files",
	"",
	"The knowledge files named above live in `references/`. Read the relevant ones before answering.",
	"",
	referenceList,
	"",
].join("\n");
fs.writeFileSync(path.join(skillDir, "SKILL.md"), skillMd);

execFileSync("zip", ["-qr", zipPath, "."], { cwd: pluginOut });
console.log(`ChatGPT plugin v${version} written to ${path.relative(projectRoot, zipPath)}`);
