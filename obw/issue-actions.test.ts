import { afterEach, expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { currentWorkPrompt, workPrompt } from "./actions";
import { createIssueBrowser, visibleIssueRows, type IssueCard } from "./issue";
import type { IssueExec } from "./workspace";

const directories: string[] = [];
afterEach(async () => { for (const directory of directories.splice(0)) await rm(directory, { recursive: true, force: true }); });
const config = { vault: "V", project: "P" };
const output = (stdout: string) => ({ code: 0, killed: false, stdout, stderr: "" });

test("project prompt overrides user default, is reread, and cannot cross a changed workspace", async () => {
	const directory = await mkdtemp(join(tmpdir(), "obw-prompt-")); directories.push(directory);
	const file = join(directory, ".obsidian.yaml");
	await writeFile(file, "vault: V\npm:\n  project: P\n  work_prompt: 'Project {card} in {vault} {unknown}'\n");
	expect(await currentWorkPrompt(directory, config, "pm/P/tasks/a.md", "User {card}")).toBe("Project pm/P/tasks/a.md in V {unknown}");
	await writeFile(file, "vault: V\npm:\n  project: P\n");
	expect(await currentWorkPrompt(directory, config, "pm/P/tasks/a.md", "User {card}")).toBe("User pm/P/tasks/a.md");
	expect(workPrompt("pm/P/tasks/a.md", "V")).toContain("pm_tick");
	await writeFile(file, "vault: Other\npm:\n  project: P\n");
	await expect(currentWorkPrompt(directory, config, "pm/P/tasks/a.md")).rejects.toThrow("Workspace changed");
});

test("pending and successful Work presses do not duplicate submission; a failed admission can retry", async () => {
	const directory = await mkdtemp(join(tmpdir(), "obw-send-")); directories.push(directory);
	await writeFile(join(directory, ".obsidian.yaml"), "vault: V\npm:\n  project: P\n");
	let calls = 0;
	let fail = true;
	const browser = createIssueBrowser(config, async (_command, args) => output(args[1] === "base:query" ? '[{"title":"A","path":"pm/P/tasks/a.md"}]' : args[2].endsWith("dashboard.base") ? "views:\n - name: All Tasks\n" : "---\ntitle: A\n---\nBody A"), {
		changed() {}, close() {}, cwd: directory,
		submitWork: async () => { calls++; if (fail) { fail = false; throw new Error("admission refused"); } },
	});
	try {
		await browser.start(""); browser.handleInput("down"); browser.handleInput("enter"); await browser.idle();
		browser.handleInput("w"); browser.handleInput("w"); await browser.idle();
		expect(calls).toBe(1); expect(browser.render().join("\n")).toContain("Could not send: admission refused");
		browser.handleInput("w"); browser.handleInput("w"); await browser.idle(); browser.handleInput("w"); await browser.idle();
		expect(calls).toBe(2); expect(browser.render().join("\n")).toContain("Sent to agent");
	} finally { browser.dispose(); }
});

test("refresh retains the latest cursor by path even when query ordering changes, and closes without another read", async () => {
	let rows: IssueCard[] = [{ title: "A", path: "pm/P/tasks/a.md" }, { title: "B", path: "pm/P/tasks/b.md" }];
	const query = Promise.withResolvers<unknown>();
	let delayed = false;
	let reads = 0;
	const exec: IssueExec = async (_command, args) => {
		reads++;
		if (args[1] === "base:query") return delayed ? query.promise : output(JSON.stringify(rows));
		return output(args[2].endsWith("dashboard.base") ? "views:\n - name: Active\n" : args[2].endsWith("b.md") ? "BODY_B" : "BODY_A");
	};
	const browser = createIssueBrowser(config, exec, { changed() {}, close() {} });
	try {
		await browser.start("Active");
		delayed = true;
		const refresh = browser.refresh();
		browser.handleInput("down");
		rows = [{ title: "B renamed", path: "pm/P/tasks/b.md" }, rows[0]];
		query.resolve(output(JSON.stringify(rows))); await refresh;
		browser.handleInput("enter"); await browser.idle();
		expect(browser.render().join("\n")).toContain("BODY_B");
		browser.dispose(); const before = reads; await browser.refresh(); expect(reads).toBe(before);
	} finally { browser.dispose(); }
});

test("filters and priority sorting preserve canonical card indices", () => {
	const cards = [{ title: "Z", path: "pm/P/tasks/z.md", priority: "high", tags: ["needle"] }, { title: "A", path: "pm/P/tasks/a.md", priority: "low", tags: ["needle"] }, { title: "Other", path: "pm/P/tasks/other.md", priority: "medium" }];
	const state = { mode: "cards" as const, view: "Active", views: [], cards, selected: 0, request: 0, query: "needle", sort: "priority" as const };
	expect(visibleIssueRows(state).map((row) => row.cardIndex)).toEqual([0, 1]);
	expect(visibleIssueRows({ ...state, priority: "low" }).map((row) => row.cardIndex)).toEqual([1]);
});

const scrollBrowser = async (lineCount: () => number) => {
	const exec: IssueExec = async (_command, args) => output(args[1] === "base:query" ? '[{"title":"A","path":"pm/P/tasks/a.md"}]' : args[2].endsWith("dashboard.base") ? "views:\n - name: All Tasks\n" : `---\ntitle: A\n---\n${Array.from({ length: lineCount() }, (_, i) => `line ${i}`).join("\n")}`);
	const browser = createIssueBrowser(config, exec, { changed() {}, close() {}, height: () => 16 });
	await browser.start(""); browser.handleInput("down"); browser.handleInput("enter"); await browser.idle();
	return browser;
};
const press = (browser: Awaited<ReturnType<typeof scrollBrowser>>, key: string, times: number) => { for (let i = 0; i < times; i++) browser.handleInput(key); };

test("extra Down presses past the bottom of a card do not accumulate", async () => {
	const browser = await scrollBrowser(() => 35);
	try {
		const top = browser.render().join("\n");
		press(browser, "down", 100);
		const bottom = browser.render().join("\n");
		expect(bottom).not.toBe(top);
		browser.handleInput("up");
		expect(browser.render().join("\n")).not.toBe(bottom);
	} finally { browser.dispose(); }
});

test("extra Up presses at the top of a card do not accumulate", async () => {
	const browser = await scrollBrowser(() => 35);
	try {
		const top = browser.render().join("\n");
		press(browser, "up", 100);
		expect(browser.render().join("\n")).toBe(top);
		browser.handleInput("down");
		expect(browser.render().join("\n")).not.toBe(top);
	} finally { browser.dispose(); }
});

test("a refresh that briefly shortens the card does not move the reader's position", async () => {
	let lines = 35;
	const browser = await scrollBrowser(() => lines);
	try {
		press(browser, "down", 15);
		const before = browser.render().join("\n");
		lines = 5; await browser.refresh(); browser.render();
		lines = 35; await browser.refresh();
		expect(browser.render().join("\n")).toBe(before);
	} finally { browser.dispose(); }
});

const diagramA = "graph TD; A-->B";
const diagramB = "graph TD; C-->D";
const fence = (diagram: string) => `\`\`\`mermaid\n${diagram}\n\`\`\``;
const mermaidBrowser = async (card: () => string, termaid: (diagram: string) => string | Error) => {
	const shCalls: string[] = [];
	const exec: IssueExec = async (command, args) => {
		if (command === "sh") {
			shCalls.push(args[3]);
			const result = termaid(args[3]);
			if (result instanceof Error) throw result;
			return output(result);
		}
		return output(args[1] === "base:query" ? '[{"title":"A","path":"pm/P/tasks/a.md"}]' : args[2].endsWith("dashboard.base") ? "views:\n - name: All Tasks\n" : card());
	};
	const browser = createIssueBrowser(config, exec, { changed() {}, close() {}, height: () => 40 });
	await browser.start(""); browser.handleInput("down"); browser.handleInput("enter"); await browser.idle();
	return { browser, shCalls };
};

test("an unchanged card refreshes without redrawing Mermaid or falling back to source", async () => {
	const { browser, shCalls } = await mermaidBrowser(() => `---\ntitle: A\n---\n${fence(diagramA)}`, (d) => `DRAWN(${d})`);
	try {
		for (let i = 0; i < 3; i++) {
			expect(browser.render().join("\n")).toContain(`DRAWN(${diagramA})`);
			const states: string[] = [];
			const sample = () => states.push(browser.render().join("\n"));
			const refresh = browser.refresh(); sample(); await refresh; sample();
			for (const state of states) { expect(state).toContain(`DRAWN(${diagramA})`); expect(state).not.toContain("```mermaid"); }
		}
		expect(shCalls.length).toBe(1);
	} finally { browser.dispose(); }
});

test("a changed card is redrawn once, and a failed drawing is retried on the next refresh", async () => {
	let diagram = diagramA;
	let failing = true;
	const { browser, shCalls } = await mermaidBrowser(() => `---\ntitle: A\n---\n${fence(diagram)}`, (d) => failing ? new Error("uvx missing") : `DRAWN(${d})`);
	try {
		await browser.refresh(); expect(shCalls.length).toBe(2);
		expect(browser.render().join("\n")).toContain("```mermaid");
		failing = false;
		await browser.refresh(); expect(shCalls.length).toBe(3);
		expect(browser.render().join("\n")).toContain(`DRAWN(${diagramA})`);
		await browser.refresh(); expect(shCalls.length).toBe(3);
		diagram = diagramB;
		await browser.refresh(); expect(shCalls.length).toBe(4);
		const text = browser.render().join("\n");
		expect(text).toContain(`DRAWN(${diagramB})`); expect(text).not.toContain(`DRAWN(${diagramA})`);
	} finally { browser.dispose(); }
});

test("with two diagrams, only the failing one is retried and the drawn one stays drawn", async () => {
	let failing = true;
	const { browser, shCalls } = await mermaidBrowser(() => `---\ntitle: A\n---\n${fence(diagramA)}\n\n${fence(diagramB)}`, (d) => d === diagramB && failing ? new Error("boom") : `DRAWN(${d})`);
	try {
		expect(shCalls.length).toBe(2);
		for (let i = 0; i < 3; i++) {
			const refresh = browser.refresh();
			expect(browser.render().join("\n")).toContain(`DRAWN(${diagramA})`);
			await refresh;
			const text = browser.render().join("\n");
			expect(text).toContain(`DRAWN(${diagramA})`); expect(text).toContain("C-->D");
		}
		expect(shCalls.filter((d) => d === diagramA).length).toBe(1);
		expect(shCalls.filter((d) => d === diagramB).length).toBe(4);
		failing = false;
		await browser.refresh(); expect(shCalls.length).toBe(6);
		await browser.refresh(); expect(shCalls.length).toBe(6);
		expect(browser.render().join("\n")).toContain(`DRAWN(${diagramB})`);
	} finally { browser.dispose(); }
});
