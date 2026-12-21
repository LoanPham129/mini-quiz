import { HttpError, json, readJson } from "./http.js";

const SESSION_MS = 8 * 60 * 60 * 1000;
const LOCK_MS = 15 * 60 * 1000;
const MAX_FAILURES = 10;

async function sha256(text) {
	const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
	return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Mật khẩu là một phần của mã băm, nên đổi mật khẩu sẽ hủy mọi phiên đăng nhập cũ.
const sessionHash = (token, env) => sha256(`${token}:${env.ADMIN_PASSWORD}`);

function readToken(request) {
	return request.headers.get("Cookie")?.match(/(?:^|;\s*)session=([a-f0-9-]+)/)?.[1];
}

function sessionCookie(request, token, maxAge) {
	const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
	return `session=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure}`;
}

export async function login(request, env) {
	if (!env.ADMIN_PASSWORD) throw new HttpError(503, "Chưa cấu hình mật khẩu quản trị (ADMIN_PASSWORD).");

	const { password } = await readJson(request);
	const ip = request.headers.get("CF-Connecting-IP") || "local";
	const now = Date.now();

	const { failures } = await env.DB.prepare(
		"SELECT COUNT(*) AS failures FROM login_failures WHERE ip = ? AND failed_at > ?",
	)
		.bind(ip, now - LOCK_MS)
		.first();
	if (failures >= MAX_FAILURES) throw new HttpError(429, "Sai mật khẩu quá nhiều lần. Vui lòng thử lại sau 15 phút.");

	if (typeof password !== "string" || (await sha256(password)) !== (await sha256(env.ADMIN_PASSWORD))) {
		await env.DB.prepare("INSERT INTO login_failures (ip, failed_at) VALUES (?, ?)").bind(ip, now).run();
		throw new HttpError(401, "Mật khẩu không đúng.");
	}

	const token = crypto.randomUUID() + crypto.randomUUID();
	await env.DB.batch([
		env.DB.prepare("DELETE FROM login_failures WHERE ip = ? OR failed_at <= ?").bind(ip, now - LOCK_MS),
		env.DB.prepare("DELETE FROM sessions WHERE expires_at <= ?").bind(now),
		env.DB.prepare("INSERT INTO sessions (token_hash, expires_at) VALUES (?, ?)").bind(
			await sessionHash(token, env),
			now + SESSION_MS,
		),
	]);
	return json({ ok: true }, 200, { "Set-Cookie": sessionCookie(request, token, SESSION_MS / 1000) });
}

export async function requireAdmin(request, env) {
	const token = readToken(request);
	const session =
		token &&
		env.ADMIN_PASSWORD &&
		(await env.DB.prepare("SELECT 1 FROM sessions WHERE token_hash = ? AND expires_at > ?")
			.bind(await sessionHash(token, env), Date.now())
			.first());
	if (!session) throw new HttpError(401, "Vui lòng đăng nhập quản trị.");
}

export async function logout(request, env) {
	await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?")
		.bind(await sessionHash(readToken(request), env))
		.run();
	return json({ ok: true }, 200, { "Set-Cookie": sessionCookie(request, "", 0) });
}
