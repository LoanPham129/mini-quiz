import { isCorrect, normalizeAnswer } from "./grading.js";
import { HttpError, json, readJson, requireText } from "./http.js";

// ---------- Ngân hàng câu hỏi ----------

// Bản tiếng Trung không bắt buộc, nhưng đã nhập thì phải đủ.
function parseChinese(zh, options) {
	if (!zh) return null;
	const text = requireText(zh.text, "nội dung câu hỏi tiếng Trung", 1000);
	if (options.length && (!Array.isArray(zh.options) || zh.options.length !== options.length)) {
		throw new HttpError(400, `Bản tiếng Trung cần đủ ${options.length} lựa chọn, mỗi dòng một lựa chọn.`);
	}
	const translated = options.map((_, i) => requireText(zh.options[i], "lựa chọn tiếng Trung", 500));
	if (new Set(translated).size !== translated.length) throw new HttpError(400, "Các lựa chọn không được trùng nhau.");
	const explanation = requireText(zh.explanation, "lời giải tiếng Trung", 2000);
	return JSON.stringify({ text, options: translated, explanation });
}

function parseQuestion(body) {
	const text = requireText(body.text, "nội dung câu hỏi", 1000);
	if (body.accepted) return parseTextQuestion(body, text);
	if (!Array.isArray(body.options) || body.options.length < 2 || body.options.length > 6) {
		throw new HttpError(400, "Mỗi câu cần từ 2 đến 6 lựa chọn.");
	}
	const options = body.options.map((o, i) => requireText(o, `lựa chọn ${"ABCDEF"[i]}`, 500));
	if (new Set(options).size !== options.length) throw new HttpError(400, "Các lựa chọn không được trùng nhau.");
	if (!Number.isInteger(body.answer) || body.answer < 0 || body.answer >= options.length) {
		throw new HttpError(400, "Vui lòng chọn một đáp án đúng.");
	}
	const explanation = requireText(body.explanation, "lời giải", 2000);
	return [text, JSON.stringify(options), body.answer, explanation, null, parseChinese(body.zh, options)];
}

function parseTextQuestion(body, text) {
	if (!Array.isArray(body.accepted) || !body.accepted.length || body.accepted.length > 20) {
		throw new HttpError(400, "Câu tự luận cần từ 1 đến 20 đáp án được chấp nhận.");
	}
	const accepted = body.accepted.map((a) => requireText(a, "đáp án được chấp nhận", 500));
	if (!accepted.every(normalizeAnswer)) throw new HttpError(400, "Đáp án không được chỉ gồm dấu câu.");
	const explanation = requireText(body.explanation, "lời giải", 2000);
	return [text, "[]", 0, explanation, JSON.stringify(accepted), parseChinese(body.zh, [])];
}

const toQuestion = (row) => ({
	...row,
	options: JSON.parse(row.options),
	accepted: JSON.parse(row.accepted),
	zh: JSON.parse(row.zh),
});

async function listQuestions(env) {
	const { results } = await env.DB.prepare(
		"SELECT id, text, options, answer, explanation, accepted, zh FROM questions ORDER BY id DESC",
	).all();
	return json(results.map(toQuestion));
}

async function createQuestion(request, env) {
	const { id } = await env.DB.prepare(
		"INSERT INTO questions (text, options, answer, explanation, accepted, zh) VALUES (?, ?, ?, ?, ?, ?) RETURNING id",
	)
		.bind(...parseQuestion(await readJson(request)))
		.first();
	return json({ id }, 201);
}

async function updateQuestion(request, env, id) {
	const { meta } = await env.DB.prepare(
		"UPDATE questions SET text = ?, options = ?, answer = ?, explanation = ?, accepted = ?, zh = ? WHERE id = ?",
	)
		.bind(...parseQuestion(await readJson(request)), id)
		.run();
	if (!meta.changes) throw new HttpError(404, "Không tìm thấy câu hỏi.");
	return json({ ok: true });
}

async function deleteQuestion(env, id) {
	const draft = await env.DB.prepare(
		`SELECT title FROM exams, json_each(exams.question_ids) AS q
		 WHERE published_at IS NULL AND q.value = ? LIMIT 1`,
	)
		.bind(id)
		.first();
	if (draft) throw new HttpError(409, `Câu này đang nằm trong đề nháp "${draft.title}". Hãy bỏ câu khỏi đề đó trước.`);
	const { meta } = await env.DB.prepare("DELETE FROM questions WHERE id = ?").bind(id).run();
	if (!meta.changes) throw new HttpError(404, "Không tìm thấy câu hỏi.");
	return json({ ok: true });
}

// ---------- Đề thi ----------

async function questionsByIds(env, ids) {
	const { results } = await env.DB.prepare(
		`SELECT id, text, options, answer, explanation, accepted, zh FROM questions
		 WHERE id IN (SELECT value FROM json_each(?))`,
	)
		.bind(JSON.stringify(ids))
		.all();
	const byId = new Map(results.map((row) => [row.id, toQuestion(row)]));
	if (byId.size !== ids.length) throw new HttpError(409, "Có câu hỏi không còn trong ngân hàng. Vui lòng chọn lại.");
	return ids.map((id) => byId.get(id));
}

async function parseExam(request, env) {
	const body = await readJson(request);
	const title = requireText(body.title, "tên đề", 200);
	const titleZh = body.titleZh ? requireText(body.titleZh, "tên đề tiếng Trung", 200) : null;
	const ids = body.questionIds;
	if (!Array.isArray(ids) || !ids.length || ids.length > 100 || !ids.every(Number.isInteger)) {
		throw new HttpError(400, "Vui lòng chọn từ 1 đến 100 câu hỏi.");
	}
	if (new Set(ids).size !== ids.length) throw new HttpError(400, "Một câu chỉ được chọn một lần.");
	// Phần trắc nghiệm trước, phần tự luận sau.
	const questions = await questionsByIds(env, ids);
	const ordered = [...questions.filter((q) => !q.accepted), ...questions.filter((q) => q.accepted)];
	return [title, titleZh, JSON.stringify(ordered.map((q) => q.id))];
}

async function listExams(env) {
	const { results } = await env.DB.prepare(
		`SELECT id, title, title_zh AS titleZh, question_ids AS questionIds, published_at IS NOT NULL AS published,
			(SELECT COUNT(*) FROM submissions WHERE exam_id = exams.id) AS submissions
		 FROM exams ORDER BY created_at DESC`,
	).all();
	return json(results.map((e) => ({ ...e, questionIds: JSON.parse(e.questionIds), published: !!e.published })));
}

async function createExam(request, env) {
	const values = await parseExam(request, env);
	const id = crypto.randomUUID().replaceAll("-", "").slice(0, 16);
	await env.DB.prepare("INSERT INTO exams (id, title, title_zh, question_ids, created_at) VALUES (?, ?, ?, ?, ?)")
		.bind(id, ...values, Date.now())
		.run();
	return json({ id }, 201);
}

// Đề đã phát hành không sửa, xóa được, để điểm cũ luôn khớp với nội dung đề.
function requireDraftChange({ meta }) {
	if (!meta.changes) throw new HttpError(409, "Đề không tồn tại hoặc đã phát hành nên không thể thay đổi.");
	return json({ ok: true });
}

async function updateExam(request, env, id) {
	const values = await parseExam(request, env);
	return requireDraftChange(
		await env.DB.prepare("UPDATE exams SET title = ?, title_zh = ?, question_ids = ? WHERE id = ? AND published_at IS NULL")
			.bind(...values, id)
			.run(),
	);
}

async function deleteExam(env, id) {
	return requireDraftChange(
		await env.DB.prepare("DELETE FROM exams WHERE id = ? AND published_at IS NULL").bind(id).run(),
	);
}

async function publishExam(env, id) {
	const exam = await env.DB.prepare("SELECT question_ids FROM exams WHERE id = ?").bind(id).first();
	if (!exam) throw new HttpError(404, "Không tìm thấy đề thi.");
	// Chụp lại nội dung câu hỏi: sửa ngân hàng về sau không làm đổi đề đã phát hành.
	const snapshot = await questionsByIds(env, JSON.parse(exam.question_ids));
	return requireDraftChange(
		await env.DB.prepare(
			"UPDATE exams SET questions = ?, published_at = ? WHERE id = ? AND question_ids = ? AND published_at IS NULL",
		)
			.bind(JSON.stringify(snapshot), Date.now(), id, exam.question_ids)
			.run(),
	);
}

// ---------- Kết quả ----------

const timeFormat = new Intl.DateTimeFormat("sv-SE", {
	timeZone: "Asia/Ho_Chi_Minh",
	dateStyle: "short",
	timeStyle: "medium",
});

// Trang quản trị và CSV cùng dùng hàm này nên số liệu luôn khớp nhau.
async function loadResults(env, id) {
	const exam = await env.DB.prepare("SELECT title, title_zh, questions FROM exams WHERE id = ? AND published_at IS NOT NULL")
		.bind(id)
		.first();
	if (!exam) throw new HttpError(404, "Không tìm thấy đề đã phát hành.");
	const questions = JSON.parse(exam.questions);
	const { results } = await env.DB.prepare(
		`SELECT name, answers, score, total, submitted_at, RANK() OVER (ORDER BY score DESC) AS rank
		 FROM submissions WHERE exam_id = ? ORDER BY rank, submitted_at`,
	)
		.bind(id)
		.all();
	return {
		title: exam.title,
		titleZh: exam.title_zh,
		questions: questions.map((q) => ({ text: q.text, zh: q.zh?.text })),
		rows: results.map((r) => ({
			rank: r.rank,
			name: r.name,
			submittedAt: timeFormat.format(r.submitted_at),
			score: r.score,
			total: r.total,
			percent: `${Math.round((r.score / r.total) * 1000) / 10}%`,
			answers: JSON.parse(r.answers).map((answer, i) => {
				const q = questions[i];
				const label = ({ options }) => (q.accepted ? answer : `${"ABCDEF"[answer]}. ${options[answer]}`);
				return { label: label(q), labelZh: q.zh ? label(q.zh) : undefined, correct: isCorrect(q, answer) };
			}),
		})),
	};
}

function csvCell(value) {
	let text = String(value);
	// Excel có thể chạy ô bắt đầu bằng các ký tự này như công thức.
	if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
	return `"${text.replaceAll('"', '""')}"`;
}

const CSV_TEXT = {
	vi: {
		head: ["Hạng", "Họ tên", "Thời gian nộp (GMT+7)", "Điểm", "Số câu", "Tỷ lệ đúng"],
		question: (n, text) => `Câu ${n}: ${text}`,
		correct: "đúng",
		wrong: "sai",
		file: "Kết quả",
	},
	zh: {
		head: ["排名", "姓名", "提交时间（GMT+7）", "得分", "题数", "正确率"],
		question: (n, text) => `第 ${n} 题：${text}`,
		correct: "正确",
		wrong: "错误",
		file: "成绩",
	},
};

async function exportCsv(request, env, id) {
	const isZh = new URL(request.url).searchParams.get("lang") === "zh";
	const text = isZh ? CSV_TEXT.zh : CSV_TEXT.vi;
	const { title, titleZh, questions, rows } = await loadResults(env, id);
	const table = [
		[...text.head, ...questions.map((q, i) => text.question(i + 1, (isZh && q.zh) || q.text))],
		...rows.map((r) => [
			r.rank,
			r.name,
			r.submittedAt,
			r.score,
			r.total,
			r.percent,
			...r.answers.map((a) => `${(isZh && a.labelZh) || a.label} (${a.correct ? text.correct : text.wrong})`),
		]),
	];
	// \uFEFF giúp Excel đọc đúng tiếng Việt.
	const csv = "\uFEFF" + table.map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
	return new Response(csv, {
		headers: {
			"Content-Type": "text/csv; charset=utf-8",
			"Content-Disposition": `attachment; filename="ket-qua-${id}.csv"; filename*=UTF-8''${encodeURIComponent(`${text.file} - ${(isZh && titleZh) || title}.csv`).replaceAll("'", "%27")}`,
			"Cache-Control": "no-store",
		},
	});
}

// ---------- Định tuyến (đã qua kiểm tra đăng nhập ở index.js) ----------

export async function handleAdmin(request, env, [resource, id, action]) {
	const key = [request.method, resource, id && ":id", action].filter(Boolean).join(" ");
	const questionId = Number(id);
	switch (key) {
		case "GET session":
			return json({ ok: true });
		case "GET questions":
			return listQuestions(env);
		case "POST questions":
			return createQuestion(request, env);
		case "PUT questions :id":
			return updateQuestion(request, env, questionId);
		case "DELETE questions :id":
			return deleteQuestion(env, questionId);
		case "GET exams":
			return listExams(env);
		case "POST exams":
			return createExam(request, env);
		case "PUT exams :id":
			return updateExam(request, env, id);
		case "DELETE exams :id":
			return deleteExam(env, id);
		case "POST exams :id publish":
			return publishExam(env, id);
		case "GET exams :id results":
			return json(await loadResults(env, id));
		case "GET exams :id csv":
			return exportCsv(request, env, id);
		default:
			throw new HttpError(404, "Không tìm thấy.");
	}
}
