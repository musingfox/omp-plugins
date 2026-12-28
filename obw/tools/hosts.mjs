import { existsSync, readFileSync, realpathSync } from "node:fs";
import { delimiter, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const hosts = {
	omp: { executable: "omp", name: "@oh-my-pi/pi-coding-agent", version: "19.8.14", entry: "index.ts" },
	pi: { executable: "pi", name: "@earendil-works/pi-coding-agent", entry: "pi.ts" },
};

function executableOnPath(name, sdkRoot) {
	for (const directory of (process.env.PATH ?? "").split(delimiter)) {
		const executable = Bun.which(name, { PATH: directory || "." });
		if (!executable) continue;
		const binary = realpathSync(executable);
		if (!binary.startsWith(`${sdkRoot}/`)) return binary;
	}
	return undefined;
}

export function installedHost(id) {
	const host = hosts[id];
	if (!host) throw new Error(`Unknown host: ${id}`);
	if (id === "omp") {
		const root = realpathSync(resolve(dirname(fileURLToPath(import.meta.url)), "../node_modules", host.name));
		const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
		if (pkg.name !== host.name || pkg.version !== host.version) {
			throw new Error(`Expected repository SDK ${host.name}@${host.version}, got ${pkg.name}@${pkg.version}`);
		}
		const binary = executableOnPath(host.executable, root);
		if (!binary) throw new Error(`Cannot locate native ${host.executable} CLI on PATH`);
		console.log(`[host:${id}] repository SDK root=${root}; ${pkg.name}@${pkg.version}; native executable=${binary}`);
		return { ...host, id, binary, root, pkg };
	}
	const override = process.env[`OBW_${id.toUpperCase()}_ROOT`];
	if (override) {
		const root = realpathSync(override);
		const found = packageHost(host, root);
		console.log(`[host:${id}] explicit root=${root}; ${found.pkg.name}@${found.pkg.version}; executable=${found.binary}`);
		return { ...host, id, ...found };
	}
	const seen = new Set();
	const tried = [];
	for (const directory of (process.env.PATH ?? "").split(delimiter)) {
		const executable = Bun.which(host.executable, { PATH: directory || "." });
		if (!executable) continue;
		const binary = realpathSync(executable);
		if (seen.has(binary)) continue;
		seen.add(binary);
		// A launcher script cannot be resolved to its package; its install
		// directory records the current release instead.
		const launched = launcherPackageRoot(host, [dirname(executable), dirname(binary)]);
		if (launched) {
			const found = packageHost(host, launched);
			console.log(`[host:${id}] selected root=${found.root}; ${found.pkg.name}@${found.pkg.version}; executable=${found.binary}`);
			return { ...host, id, ...found };
		}
		let found;
		for (let root = dirname(binary); ; root = dirname(root)) {
			const manifest = join(root, "package.json");
			if (existsSync(manifest)) {
				const pkg = JSON.parse(readFileSync(manifest, "utf8"));
				found = { root, pkg };
				break;
			}
			if (dirname(root) === root) break;
		}
		if (found?.pkg.name === host.name) {
			const selected = packageHost(host, found.root);
			console.log(`[host:${id}] selected root=${selected.root}; ${selected.pkg.name}@${selected.pkg.version}; executable=${selected.binary}`);
			return { ...host, id, ...selected };
		}
		tried.push(binary);
		console.warn(`[host:${id}] WARNING: PATH candidate ${binary} is ${found ? `${found.pkg.name}@${found.pkg.version}` : "not an installed package"}; expected ${host.name}; not selected`);
	}
	throw new Error(`Cannot locate installed ${host.name} on PATH (looked at: ${tried.join(", ") || `no ${host.executable} executable`}); set OBW_${id.toUpperCase()}_ROOT to an explicitly verified installed root`);
}

// The package must be the named host; its version is whatever is installed
// (hosts self-update), reported by the caller rather than compared.
function packageHost(host, root) {
	const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
	if (pkg.name !== host.name) throw new Error(`Root ${root}: expected ${host.name}, got ${pkg.name}@${pkg.version}`);
	const entry = typeof pkg.bin === "string" ? pkg.bin : pkg.bin?.[host.executable];
	if (!entry) throw new Error(`Root ${root} has no ${host.executable} executable`);
	// node runs the package's own entry; the PATH launcher is a shell script.
	return { root, pkg, binary: realpathSync(join(root, entry)) };
}

// The launcher sits in <dir>; <dir>/../install/current-version names the
// release whose package lives in install/releases/<version>/node_modules.
function launcherPackageRoot(host, directories) {
	for (const directory of new Set(directories)) {
		const install = resolve(directory, "../install");
		const marker = join(install, "current-version");
		if (!existsSync(marker)) continue;
		const version = readFileSync(marker, "utf8").trim();
		const root = join(install, "releases", version, "node_modules", host.name);
		if (!version || !existsSync(join(root, "package.json"))) {
			throw new Error(`${marker} names version "${version}" but ${host.name} is not installed at ${root}`);
		}
		return realpathSync(root);
	}
	return undefined;
}

// Only the installed package's public exports with an explicit types condition
// may become TypeScript paths. Runtime source exports are never substituted.
export function declarationPaths(host) {
	const paths = {};
	for (const [key, value] of Object.entries(host.pkg.exports ?? {})) {
		if (!key.startsWith(".") || typeof value?.types !== "string") continue;
		const specifier = key === "." ? host.name : `${host.name}/${key.slice(2)}`;
		const target = resolve(host.root, value.types);
		if (!target.includes("*") && !existsSync(target)) {
			throw new Error(`Missing installed declaration: ${target}`);
		}
		paths[specifier] = [target];
	}
	if (!paths[host.name]) throw new Error(`${host.name} has no root exports.types`);
	return paths;
}

export function requireEntry(id, packageDir) {
	const host = hosts[id];
	if (!host) throw new Error(`Unknown host: ${id}`);
	const pkg = JSON.parse(readFileSync(join(packageDir, "package.json"), "utf8"));
	const entries = pkg[id]?.extensions;
	if (!existsSync(join(packageDir, host.entry)) || !Array.isArray(entries) || !entries.includes(`./${host.entry}`)) {
		throw new Error(`PENDING: ${id} entry ${host.entry} and ${id}.extensions are not implemented (dual-host-plan §6 step 6)`);
	}
	return entries.map((entry) => realpathSync(resolve(packageDir, entry)));
}
