import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { declarationPaths, installedHost } from "./hosts.mjs";
import { bunTypecheckEnvironment, coreTypecheckConfig, hostTypecheckConfig, nativeDeclarationPaths, tuiDeclarationPaths } from "./typecheck-config.mjs";

const packageDir = fileURLToPath(new URL("../", import.meta.url));

test("pi source check selects official Node 22 declarations and excludes every test", () => {
	const host = installedHost("pi");
	const config = hostTypecheckConfig("pi", packageDir, host);
	const nodeRoot = resolve(packageDir, "node_modules/@types/node");
	expect(config.compilerOptions.types).toEqual(["node"]);
	expect(config.compilerOptions.typeRoots).toEqual([resolve(packageDir, "node_modules/@types")]);
	expect(config.compilerOptions.paths).toEqual({
		...declarationPaths(host),
		...tuiDeclarationPaths(host),
		node: [resolve(nodeRoot, "index.d.ts")],
		path: [resolve(nodeRoot, "path.d.ts")],
		"node:path": [resolve(nodeRoot, "path.d.ts")],
		"@modelcontextprotocol/sdk/*": [resolve(packageDir, "node_modules/@modelcontextprotocol/sdk/dist/esm/*")],
	});
	expect(config.exclude).toContain("../**/*.test.ts");
	expect(config.exclude).toContain("../index.ts");
	expect(config.compilerOptions.strict).toBe(true);
	expect(config.compilerOptions.noEmit).toBe(true);
	expect(config.compilerOptions).not.toHaveProperty("skipLibCheck");
});

test("Bun type reference root resolves only the official Node 26 alias", () => {
	const root = mkdtempSync(join(tmpdir(), "obw-bun-types-"));
	try {
		const config = bunTypecheckEnvironment(packageDir, root);
		const nodeRoot = resolve(packageDir, "node_modules/@types/node-bun");
		expect(config.typeRoots).toEqual([root]);
		expect(config.paths.node).toEqual([join(nodeRoot, "index.d.ts")]);
		expect(realpathSync(join(root, "node"))).toBe(realpathSync(nodeRoot));
		expect(JSON.parse(readFileSync(join(root, "node/package.json"), "utf8")).version).toBe("26.6.5");
		expect(realpathSync(join(root, "bun"))).toBe(realpathSync(resolve(packageDir, "node_modules/@types/bun")));
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("OMP 19.8.14 source check uses official SDK, TUI and native exports with its existing library-check policy", () => {
	const host = installedHost("omp");
	const root = mkdtempSync(join(tmpdir(), "obw-omp-types-"));
	let config;
	try { config = hostTypecheckConfig("omp", packageDir, host, root); }
	finally { rmSync(root, { recursive: true, force: true }); }
	expect(config.compilerOptions.types).toEqual(["bun"]);
	expect(config.compilerOptions.typeRoots).toEqual([root]);
	expect(config.compilerOptions.paths).toEqual({
		...declarationPaths(host), ...tuiDeclarationPaths(host), ...nativeDeclarationPaths(host),
		node: [resolve(packageDir, "node_modules/@types/node-bun/index.d.ts")],
	});
	expect(config.include).toEqual(["../**/*.ts"]);
	expect(config.exclude).not.toContain("../**/*.test.ts");
	expect(config.exclude).toContain("../pi.ts");
	expect(config.compilerOptions.skipLibCheck).toBe(true);
});

test("Bun core check covers contracts and named host-free units without either adapter", () => {
	const config = coreTypecheckConfig();
	expect(config.compilerOptions.types).toEqual(["bun"]);
	expect(config.include).toEqual([
		"../contracts.test.ts", "../workspace.ts", "../workspace.test.ts",
		"../session.ts", "../session.test.ts", "../issue.ts", "../issue.test.ts",
		"../writeback.ts", "../writeback.test.ts", "../pm.ts", "../pm.test.ts",
	]);
	expect(config.compilerOptions).not.toHaveProperty("paths");
	expect(config.compilerOptions).not.toHaveProperty("skipLibCheck");
});

test("host TUI declarations are matched to the installed host version, not a pinned number", () => {
	const root = mkdtempSync(join(tmpdir(), "obw-tui-types-"));
	try {
		const host = join(root, "node_modules/@earendil-works/pi-coding-agent");
		const tui = join(root, "node_modules/@earendil-works/pi-tui");
		mkdirSync(host, { recursive: true });
		mkdirSync(tui, { recursive: true });
		writeFileSync(join(tui, "index.d.ts"), "export {};\n");
		writeFileSync(join(tui, "package.json"), JSON.stringify({ name: "@earendil-works/pi-tui", version: "9.9.9", exports: { ".": { types: "./index.d.ts" } } }));
		const fake = { id: "pi", name: "@earendil-works/pi-coding-agent", root: host, pkg: { name: "@earendil-works/pi-coding-agent", version: "9.9.9" } };
		expect(tuiDeclarationPaths(fake)).toEqual({ "@earendil-works/pi-tui": [join(tui, "index.d.ts")] });
		expect(() => tuiDeclarationPaths({ ...fake, pkg: { ...fake.pkg, version: "9.9.8" } })).toThrow("Expected @earendil-works/pi-tui@9.9.8, got @earendil-works/pi-tui@9.9.9");
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});
