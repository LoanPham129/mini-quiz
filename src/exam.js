import { isCorrect } from "./grading.js";
import { HttpError, json, readJson, requireText } from "./http.js";

// Trả về câu trả lời hợp lệ, hoặc null nếu chưa trả lời.
function readAnswer(q, value) {
	if (q.accepted) return typeof value === "string" && value.trim() ? requireText(value, "câu trả lời", 500) : null;
	return Number.isInteger(value) && value >= 0 && value < q.options.length ? value : null;
}

async function loadPublished(env, id) {
	const exam = await env.DB.prepare("SELECT title, title_zh, questions FROM exams WHERE id = ? AND published_at IS NOT NULL")
		.bind(id)
		.first();
	if (!exam) throw new HttpError(404, "Không tìm thấy đề thi. Vui lòng kiểm tra lại liên kết.");
	return { title: exam.title, titleZh: exam.title_zh, questions: JSON.parse(exam.questions) };
}

export async function getExam(env, id) {
	const { title, titleZh, questions } = await loadPublished(env, id);
	// Không gửi đáp án và lời giải trước khi nộp bài. Câu tự luận có options rỗng.
	const visible = ({ text, options }) => ({ text, options });
	return json({
		title,
		titleZh,
		questions: questions.map((q) => ({ id: q.id, ...visible(q), zh: q.zh ? visible(q.zh) : undefined })),
	});
}

// content là câu gốc hoặc bản tiếng Trung của câu đó.
function explain(q, answer, content) {
	return {
		text: content.text,
		yourAnswer: q.accepted ? answer : content.options[answer],
		correctAnswer: q.accepted ? q.accepted.join(" / ") : content.options[q.answer],
		explanation: content.explanation,
	};
}

export async function submitExam(request, env, examId) {
	const { questions } = await loadPublished(env, examId);
	const body = await readJson(request);
	const name = requireText(body.name, "họ tên", 100);

	const given = Object(body.answers);
	const answers = questions.map((q) => readAnswer(q, given[q.id]));
	const missing = answers.flatMap((a, i) => (a === null ? [i + 1] : []));
	if (missing.length) throw new HttpError(400, `Bạn chưa trả lời câu ${missing.join(", ")}.`);

	if (typeof body.attemptId !== "string" || !/^[a-f0-9-]{36}$/.test(body.attemptId)) {
		throw new HttpError(400, "Mã lượt làm bài không hợp lệ. Vui lòng tải lại trang.");
	}

	const wrong = questions.flatMap((q, i) =>
		isCorrect(q, answers[i])
			? []
			: [
					{
						number: i + 1,
						...explain(q, answers[i], q),
						zh: q.zh ? explain(q, answers[i], q.zh) : undefined,
					},
				],
	);
	const total = questions.length;
	const score = total - wrong.length;

	// attemptId giúp một lượt không bị lưu hai lần khi mạng chập chờn và trình duyệt gửi lại.
	await env.DB.prepare(
		`INSERT INTO submissions (id, exam_id, name, answers, score, total, submitted_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING`,
	)
		.bind(body.attemptId, examId, name, JSON.stringify(answers), score, total, Date.now())
		.run();

	return json({ name, score, total, wrong });
}
