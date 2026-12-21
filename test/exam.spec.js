import { env } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import schema from "../migrations/0001_init.sql?raw";
import samples from "../migrations/0002_sample_questions.sql?raw";
import worker from "../src";

const BASE = "http://example.com/api";

async function call(method, path, body, { cookie, ip, origin } = {}) {
	const headers = { "CF-Connecting-IP": ip ?? "10.0.0.1" };
	if (cookie) headers.Cookie = cookie;
	if (origin) headers.Origin = origin;
	const res = await worker.fetch(
		new Request(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }),
		env,
	);
	const isJson = res.headers.get("Content-Type")?.includes("json");
	// arrayBuffer giữ lại ký tự BOM ở đầu CSV
	const data = isJson
		? await res.json()
		: new TextDecoder("utf-8", { ignoreBOM: true }).decode(await res.arrayBuffer());
	return { status: res.status, data, cookie: res.headers.get("Set-Cookie")?.split(";")[0] };
}

const login = async () => (await call("POST", "/admin/login", { password: "test-password" })).cookie;
const submit = (exam, name, answers, attemptId = crypto.randomUUID()) =>
	call("POST", `/exams/${exam}/submissions`, { attemptId, name, answers });

async function publish(cookie, title, questionIds) {
	const { data } = await call("POST", "/admin/exams", { title, questionIds }, { cookie });
	expect((await call("POST", `/admin/exams/${data.id}/publish`, undefined, { cookie })).status).toBe(200);
	return data.id;
}

beforeAll(async () => {
	for (const sql of [schema, samples]) {
		const statements = sql.split(/;\s*(?:\r?\n|$)/).filter((s) => s.trim());
		await env.DB.batch(statements.map((s) => env.DB.prepare(s)));
	}
});

describe("tiêu chí 1: câu hỏi và đề thi", () => {
	it("thêm, sửa, xóa câu hỏi", async () => {
		const cookie = await login();
		const question = { text: "1 + 1 = ?", options: ["1", "2"], answer: 1, explanation: "Phép cộng." };
		const { status, data } = await call("POST", "/admin/questions", question, { cookie });
		expect(status).toBe(201);

		await call("PUT", `/admin/questions/${data.id}`, { ...question, text: "1 + 2 = ?", options: ["2", "3"] }, { cookie });
		const list = (await call("GET", "/admin/questions", undefined, { cookie })).data;
		expect(list.find((q) => q.id === data.id)).toMatchObject({ text: "1 + 2 = ?", options: ["2", "3"], answer: 1 });

		expect((await call("DELETE", `/admin/questions/${data.id}`, undefined, { cookie })).status).toBe(200);
		const after = (await call("GET", "/admin/questions", undefined, { cookie })).data;
		expect(after.some((q) => q.id === data.id)).toBe(false);
	});

	it.each([
		{ text: " ", options: ["a", "b"], answer: 0, explanation: "x" },
		{ text: "x", options: ["a"], answer: 0, explanation: "x" },
		{ text: "x", options: ["a", "a"], answer: 0, explanation: "x" },
		{ text: "x", options: ["a", ""], answer: 0, explanation: "x" },
		{ text: "x", options: ["a", "b"], answer: 2, explanation: "x" },
		{ text: "x", options: ["a", "b"], answer: null, explanation: "x" },
		{ text: "x", options: ["a", "b"], answer: 0, explanation: "" },
	])("từ chối câu hỏi không hợp lệ %#", async (question) => {
		expect((await call("POST", "/admin/questions", question, { cookie: await login() })).status).toBe(400);
	});

	it("đề đã phát hành không đổi khi sửa hoặc xóa câu trong ngân hàng", async () => {
		const cookie = await login();
		const q = { text: "Gốc", options: ["đúng", "sai"], answer: 0, explanation: "x" };
		const { id } = (await call("POST", "/admin/questions", q, { cookie })).data;
		const draft = (await call("POST", "/admin/exams", { title: "Nháp", questionIds: [id] }, { cookie })).data.id;

		expect((await call("GET", `/exams/${draft}`)).status).toBe(404);
		expect((await call("DELETE", `/admin/questions/${id}`, undefined, { cookie })).status).toBe(409);
		await call("POST", `/admin/exams/${draft}/publish`, undefined, { cookie });

		await call("PUT", `/admin/questions/${id}`, { ...q, text: "Đã sửa", answer: 1 }, { cookie });
		expect((await call("DELETE", `/admin/questions/${id}`, undefined, { cookie })).status).toBe(200);
		expect((await call("GET", `/exams/${draft}`)).data.questions[0].text).toBe("Gốc");
		expect((await submit(draft, "Thử", { [id]: 0 })).data.score).toBe(1);

		expect((await call("PUT", `/admin/exams/${draft}`, { title: "Khác", questionIds: [1] }, { cookie })).status).toBe(409);
		expect((await call("DELETE", `/admin/exams/${draft}`, undefined, { cookie })).status).toBe(409);
	});
});

describe("tiêu chí 2: làm bài, xếp hạng, CSV", () => {
	it("đúng kịch bản An và Bình, hai đề tách biệt", async () => {
		const cookie = await login();
		const a = await publish(cookie, "Đề A", [1, 2, 3]);
		const b = await publish(cookie, "Đề B", [4, 5, 6]);

		const examA = (await call("GET", `/exams/${a}`)).data;
		expect(examA.questions.map((q) => q.id)).toEqual([1, 2, 3]);
		expect((await call("GET", `/exams/${b}`)).data.questions.map((q) => q.id)).toEqual([4, 5, 6]);
		for (const q of examA.questions) expect(Object.keys(q).sort()).toEqual(["id", "options", "text"]);

		expect((await submit(a, "An", { 1: 1, 2: 0, 3: 2 })).data).toMatchObject({ score: 3, total: 3, wrong: [] });
		const binh = (await submit(a, "Bình", { 1: 0, 2: 0, 3: 2 })).data;
		expect(binh.score).toBe(2);
		expect(binh.wrong).toHaveLength(1);
		expect(binh.wrong[0]).toMatchObject({ number: 1, yourAnswer: "-32°C (-32°F)", correctAnswer: "-40°C (-40°F)" });
		expect(binh.wrong[0].explanation).toBeTruthy();
		await submit(a, "Bình", { 1: 1, 2: 0, 3: 2 });
		await submit(b, "Chi", { 4: 1, 5: 0, 6: 2 });

		const { rows } = (await call("GET", `/admin/exams/${a}/results`, undefined, { cookie })).data;
		expect(rows.map((r) => [r.rank, r.name, r.score, r.percent])).toEqual([
			[1, "An", 3, "100%"],
			[1, "Bình", 3, "100%"],
			[3, "Bình", 2, "66.7%"],
		]);
		expect(rows[2].answers.map((x) => x.correct)).toEqual([false, true, true]);
		const resultsB = (await call("GET", `/admin/exams/${b}/results`, undefined, { cookie })).data;
		expect(resultsB.rows.map((r) => r.name)).toEqual(["Chi"]);

		const csv = (await call("GET", `/admin/exams/${a}/csv`, undefined, { cookie })).data;
		expect(csv.startsWith("\uFEFF")).toBe(true);
		const lines = csv.trim().split("\r\n");
		expect(lines).toHaveLength(4);
		rows.forEach((r, i) => {
			const start = [r.rank, r.name, r.submittedAt, r.score, r.total, r.percent].map((v) => `"${v}"`).join(",");
			expect(lines[i + 1].startsWith(start)).toBe(true);
		});
	});

	it("nhắc khi thiếu tên hoặc bỏ trống câu, và không lưu lượt đó", async () => {
		const cookie = await login();
		const id = await publish(cookie, "Đề thiếu", [1, 2, 3]);
		expect(await submit(id, "  ", { 1: 1, 2: 0, 3: 2 })).toMatchObject({ status: 400 });
		const missing = await submit(id, "An", { 1: 1, 3: 9 });
		expect(missing).toMatchObject({ status: 400, data: { error: "Bạn chưa trả lời câu 2, 3." } });
		expect((await call("GET", `/admin/exams/${id}/results`, undefined, { cookie })).data.rows).toEqual([]);
	});

	it("gửi lại cùng một lượt không tạo bản ghi trùng", async () => {
		const cookie = await login();
		const id = await publish(cookie, "Đề gửi lại", [1]);
		const attempt = crypto.randomUUID();
		await submit(id, "An", { 1: 1 }, attempt);
		await submit(id, "An", { 1: 1 }, attempt);
		expect((await call("GET", `/admin/exams/${id}/results`, undefined, { cookie })).data.rows).toHaveLength(1);
	});

	it("CSV vô hiệu hóa công thức trong họ tên", async () => {
		const cookie = await login();
		const id = await publish(cookie, "Đề công thức", [1]);
		await submit(id, '=HYPERLINK("x")', { 1: 1 });
		const csv = (await call("GET", `/admin/exams/${id}/csv`, undefined, { cookie })).data;
		expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
	});
});

describe("tiêu chí 3: quyền truy cập", () => {
	it("khách không gọi được API quản trị", async () => {
		const cookie = await login();
		const id = await publish(cookie, "Đề riêng", [1]);
		const paths = [
			["GET", "/admin/questions"],
			["POST", "/admin/questions"],
			["PUT", "/admin/questions/1"],
			["DELETE", "/admin/questions/1"],
			["GET", "/admin/exams"],
			["POST", "/admin/exams"],
			["PUT", `/admin/exams/${id}`],
			["DELETE", `/admin/exams/${id}`],
			["POST", `/admin/exams/${id}/publish`],
			["GET", `/admin/exams/${id}/results`],
			["GET", `/admin/exams/${id}/csv`],
		];
		for (const [method, path] of paths) {
			expect((await call(method, path, method === "GET" ? undefined : {})).status, `${method} ${path}`).toBe(401);
			expect((await call(method, path, method === "GET" ? undefined : {}, { cookie: "session=abc" })).status).toBe(401);
		}
		expect((await call("GET", `/exams/${id}/submissions`)).status).toBe(404);
	});

	it("đăng xuất hủy phiên, đăng nhập lại vẫn còn dữ liệu", async () => {
		const cookie = await login();
		const id = await publish(cookie, "Đề lịch sử", [1]);
		await submit(id, "An", { 1: 1 });
		await call("POST", "/admin/logout", undefined, { cookie });
		expect((await call("GET", "/admin/exams", undefined, { cookie })).status).toBe(401);
		const again = await login();
		expect((await call("GET", `/admin/exams/${id}/results`, undefined, { cookie: again })).data.rows).toHaveLength(1);
	});

	it("chặn yêu cầu từ trang web khác", async () => {
		const cookie = await login();
		const res = await call("DELETE", "/admin/questions/1", undefined, { cookie, origin: "https://evil.example" });
		expect(res.status).toBe(403);
	});

	it("khóa đăng nhập sau 10 lần sai", async () => {
		const ip = "10.0.0.99";
		for (let i = 0; i < 10; i++) {
			expect((await call("POST", "/admin/login", { password: "sai" }, { ip })).status).toBe(401);
		}
		expect((await call("POST", "/admin/login", { password: "test-password" }, { ip })).status).toBe(429);
	});
});
