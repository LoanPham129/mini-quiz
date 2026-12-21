import { env } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import schema from "../migrations/0001_init.sql?raw";
import samples from "../migrations/0002_sample_questions.sql?raw";
import textQuestions from "../migrations/0003_text_questions.sql?raw";
import chinese from "../migrations/0004_chinese_content.sql?raw";
import worker from "../src";
import { isCorrect } from "../src/grading.js";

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

// Hai đề phát hành trước khi có bản tiếng Trung; câu trong đề thứ hai không còn khớp với ngân hàng.
const SNAPSHOT = "json_object('id', id, 'text', text, 'options', json(options), 'answer', answer, 'explanation', explanation, 'accepted', NULL)";
const OLD_EXAMS = `INSERT INTO exams (id, title, question_ids, questions, created_at, published_at)
	SELECT 'old1', 'Đề cũ', '[3,1]', json_array(
		(SELECT ${SNAPSHOT} FROM questions WHERE id = 3), (SELECT ${SNAPSHOT} FROM questions WHERE id = 1)), 1, 1;
INSERT INTO exams (id, title, question_ids, questions, created_at, published_at)
	VALUES ('old2', 'Đề cũ 2', '[1]', '[{"id":1,"text":"Khác","options":["a","b"],"answer":0,"explanation":"x","accepted":null}]', 1, 1);`;

beforeAll(async () => {
	for (const sql of [schema, samples, textQuestions, OLD_EXAMS, chinese]) {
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
		{ text: "x", accepted: [], explanation: "x" },
		{ text: "x", accepted: "a", explanation: "x" },
		{ text: "x", accepted: ["a", " "], explanation: "x" },
		{ text: "x", accepted: ["。"], explanation: "x" },
		{ text: "x", accepted: ["a"], explanation: "" },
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
		for (const q of examA.questions) {
			expect(Object.keys(q).sort()).toEqual(["id", "options", "text", "zh"]);
			expect(Object.keys(q.zh).sort()).toEqual(["options", "text"]);
		}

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

		const zh = (await call("GET", `/admin/exams/${a}/csv?lang=zh`, undefined, { cookie })).data.trim().split("\r\n");
		expect(zh).toHaveLength(4);
		expect(zh[0].startsWith('"排名","姓名","提交时间（GMT+7）","得分","题数","正确率","第 1 题：')).toBe(true);
		expect(zh[0]).toContain("第 2 题：哪种金属在室温下呈液态？");
		expect(zh[3]).toContain("A. 汞（Hg） (正确)");
		expect(zh[3]).toContain("(错误)");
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

describe("câu tự luận máy tự chấm", () => {
	it.each([
		["我会游泳。", " 我会 游泳 ", true],
		["你会游泳吗？", "你会游泳吗?", true],
		["2件", "２件", true],
		["Hello", "hello!", true],
		["5", "5.", true],
		["我会游泳", "我不会游泳", false],
		["1.5", "15", false],
		["8:30", "830", false],
		["-5", "5", false],
	])("đáp án %s, trả lời %s: %s", (accepted, given, expected) => {
		expect(isCorrect({ accepted: [accepted] }, given)).toBe(expected);
	});

	it("xếp sau phần trắc nghiệm, không lộ đáp án, chấm và xuất CSV", async () => {
		const cookie = await login();
		const q = { text: "Dịch: Tôi biết bơi.", accepted: ["我会游泳", "我能游泳"], explanation: "会 là biết." };
		const { id } = (await call("POST", "/admin/questions", q, { cookie })).data;
		const exam = await publish(cookie, "Đề hỗn hợp", [id, 1]);

		const { questions } = (await call("GET", `/exams/${exam}`)).data;
		expect(questions.map((x) => x.id)).toEqual([1, id]);
		expect(questions[1]).toEqual({ id, text: q.text, options: [] });

		expect(await submit(exam, "An", { 1: 1, [id]: "  " })).toMatchObject({
			status: 400,
			data: { error: "Bạn chưa trả lời câu 2." },
		});
		expect((await submit(exam, "An", { 1: 1, [id]: 0 })).status).toBe(400);
		expect((await submit(exam, "An", { 1: 1, [id]: "我能游泳。" })).data).toMatchObject({ score: 2, wrong: [] });
		expect((await submit(exam, "Bình", { 1: 1, [id]: "=1+1" })).data).toMatchObject({
			score: 1,
			wrong: [{ number: 2, yourAnswer: "=1+1", correctAnswer: "我会游泳 / 我能游泳", explanation: "会 là biết." }],
		});

		const { rows } = (await call("GET", `/admin/exams/${exam}/results`, undefined, { cookie })).data;
		expect(rows.map((r) => [r.name, r.answers[1]])).toEqual([
			["An", { label: "我能游泳。", correct: true }],
			["Bình", { label: "=1+1", correct: false }],
		]);
		const csv = (await call("GET", `/admin/exams/${exam}/csv`, undefined, { cookie })).data;
		expect(csv).toContain(`"我能游泳。 (đúng)"`);
		expect(csv).toContain(`"'=1+1 (sai)"`);
	});

	it("đổi loại câu hỏi khi sửa", async () => {
		const cookie = await login();
		const text = { text: "x", accepted: ["a"], explanation: "x" };
		const { id } = (await call("POST", "/admin/questions", text, { cookie })).data;
		const choice = { text: "x", options: ["a", "b"], answer: 1, explanation: "x" };
		await call("PUT", `/admin/questions/${id}`, choice, { cookie });
		const list = (await call("GET", "/admin/questions", undefined, { cookie })).data;
		expect(list.find((x) => x.id === id)).toMatchObject({ ...choice, accepted: null });
	});
});

describe("bản tiếng Trung của nội dung", () => {
	it("bổ sung cho đề đã phát hành, giữ thứ tự và nội dung gốc", async () => {
		const { questions } = (await call("GET", "/exams/old1")).data;
		expect(questions.map((q) => q.id)).toEqual([3, 1]);
		expect(questions[1].text).toContain("độ C");
		expect(questions[1].zh.text).toContain("摄氏度");
		expect((await submit("old1", "An", { 3: 2, 1: 1 })).data.score).toBe(2);
		expect((await call("GET", "/exams/old2")).data.questions).toEqual([{ id: 1, text: "Khác", options: ["a", "b"] }]);
	});

	it("lưu, phát hành và hiện ở bài thi, lời giải, kết quả", async () => {
		const cookie = await login();
		const zh = { text: "题目", options: ["对", "错"], explanation: "解析" };
		const q = { text: "Hỏi", options: ["đúng", "sai"], answer: 0, explanation: "vì", zh };
		const { id } = (await call("POST", "/admin/questions", q, { cookie })).data;
		const bank = (await call("GET", "/admin/questions", undefined, { cookie })).data;
		expect(bank.find((x) => x.id === id).zh).toEqual(zh);

		const body = { title: "Đề", titleZh: "试卷", questionIds: [id] };
		const exam = (await call("POST", "/admin/exams", body, { cookie })).data.id;
		await call("PUT", `/admin/exams/${exam}`, { ...body, titleZh: "新试卷" }, { cookie });
		await call("POST", `/admin/exams/${exam}/publish`, undefined, { cookie });

		expect((await call("GET", `/exams/${exam}`)).data).toEqual({
			title: "Đề",
			titleZh: "新试卷",
			questions: [{ id, text: "Hỏi", options: ["đúng", "sai"], zh: { text: "题目", options: ["对", "错"] } }],
		});
		const { wrong } = (await submit(exam, "An", { [id]: 1 })).data;
		expect(wrong[0].zh).toEqual({ text: "题目", yourAnswer: "错", correctAnswer: "对", explanation: "解析" });
		const results = (await call("GET", `/admin/exams/${exam}/results`, undefined, { cookie })).data;
		expect(results).toMatchObject({ titleZh: "新试卷", questions: [{ text: "Hỏi", zh: "题目" }] });
		expect(results.rows[0].answers[0]).toEqual({ label: "B. sai", labelZh: "B. 错", correct: false });
	});

	it.each([
		{ text: "", options: ["对", "错"], explanation: "x" },
		{ text: "x", options: ["对"], explanation: "x" },
		{ text: "x", options: ["对", "对"], explanation: "x" },
		{ text: "x", options: ["对", "错"], explanation: "" },
		"x",
	])("từ chối bản tiếng Trung thiếu hoặc sai %#", async (zh) => {
		const q = { text: "x", options: ["a", "b"], answer: 0, explanation: "x", zh };
		expect((await call("POST", "/admin/questions", q, { cookie: await login() })).status).toBe(400);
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
