import { $, add, api } from "/common.js";
import { lang, say, sayContent } from "/i18n.js";

const LETTERS = "ABCDEF";
let questions = [];
let editingQuestion = null;
let editingExam = null;

// ---------- Dùng chung ----------

function showLogin() {
	for (const id of ["nav", "questions", "exams", "results"]) $(id).hidden = true;
	$("login").hidden = false;
	$("password").focus();
}

// Chạy một thao tác, hiện lỗi hoặc thông báo; hết phiên thì quay về màn hình đăng nhập.
async function run(action, notice = "") {
	say($("error"), "");
	say($("notice"), "");
	try {
		await action();
		say($("notice"), notice);
	} catch (e) {
		if (e.status === 401) showLogin();
		say($("error"), e.message);
		$("error").scrollIntoView({ block: "nearest" });
	}
}

// Thêm phần tử có chữ của giao diện (được dịch); nội dung do người dùng nhập thì dùng add.
const addText = (parent, tag, vi, props) => say(add(parent, tag, "", props), vi);
const addContent = (parent, tag, original, zh, frame, props) => sayContent(add(parent, tag, "", props), original, zh, frame);

function button(parent, vi, className, onClick) {
	return addText(parent, "button", vi, { type: "button", className, onclick: onClick });
}

function confirmAction(yes, original, zh, frame) {
	sayContent($("confirm-text"), original, zh, frame);
	say($("confirm-yes"), yes);
	$("confirm").showModal();
	// Nghe nút bấm thay vì sự kiện close, vì close có thể đến chậm. Nhấn Esc thì chỉ đóng hộp thoại.
	return new Promise((resolve) => {
		$("confirm").querySelector("form").onsubmit = (event) => resolve(event.submitter.value === "yes");
	});
}

async function show(view) {
	await (view === "questions" ? loadQuestions() : loadExams());
	$("login").hidden = true;
	$("nav").hidden = false;
	for (const id of ["questions", "exams", "results"]) $(id).hidden = id !== view;
	for (const b of document.querySelectorAll("[data-view]")) {
		if (b.dataset.view === view) b.setAttribute("aria-current", "page");
		else b.removeAttribute("aria-current");
	}
}

// ---------- Câu hỏi ----------

function addOption(text = "", checked = false) {
	const row = add($("options"), "div", "", { className: "option" });
	add(row, "input", "", { type: "radio", name: "answer", checked, required: true });
	add(row, "input", "", { type: "text", value: text, maxLength: 500, required: true });
	button(row, "Bỏ", "plain", () => {
		row.remove();
		updateOptions();
	});
	updateOptions();
}

function updateOptions() {
	const rows = [...$("options").children];
	rows.forEach((row, i) => {
		const [radio, text, remove] = row.children;
		say(radio, `Đáp án đúng là ${LETTERS[i]}`, "aria-label");
		say(text, `Lựa chọn ${LETTERS[i]}`, "placeholder");
		say(text, `Lựa chọn ${LETTERS[i]}`, "aria-label");
		remove.disabled = rows.length <= 2;
	});
	$("add-option").disabled = rows.length >= 6;
}

// Tắt nhóm ô đang ẩn để trình duyệt không bắt điền chúng.
function updateType() {
	const isText = $("question-type").value === "text";
	$("choice-fields").hidden = $("choice-fields").disabled = isText;
	$("text-fields").hidden = $("text-fields").disabled = !isText;
	$("zh-options-field").hidden = isText;
}

function fillQuestionForm(q) {
	editingQuestion = q?.id ?? null;
	say($("question-heading"), q ? "Sửa câu hỏi" : "Thêm câu hỏi");
	$("question-cancel").hidden = !q;
	$("question-text").value = q?.text ?? "";
	$("question-explanation").value = q?.explanation ?? "";
	$("question-type").value = q?.accepted ? "text" : "choice";
	$("question-accepted").value = q?.accepted?.join("\n") ?? "";
	$("zh-text").value = q?.zh?.text ?? "";
	$("zh-options").value = q?.zh?.options.join("\n") ?? "";
	$("zh-explanation").value = q?.zh?.explanation ?? "";
	$("question-zh").open = !!q?.zh;
	$("options").textContent = "";
	const options = q && !q.accepted ? q.options : ["", "", ""];
	options.forEach((text, i) => addOption(text, !q?.accepted && i === q?.answer));
	updateType();
}

async function loadQuestions() {
	questions = await api("/api/admin/questions");
	say($("question-count"), `Ngân hàng câu hỏi (${questions.length})`);
	$("question-list").textContent = "";
	for (const q of questions) {
		const card = add($("question-list"), "div", "", { className: "card" });
		addContent(card, "h3", q.text, q.zh?.text);
		q.options.forEach((o, i) => {
			const frame = (text) => `${LETTERS[i]}. ${text}${i === q.answer ? " ✓" : ""}`;
			addContent(card, "p", o, q.zh?.options[i], frame, { className: i === q.answer ? "correct" : "" });
		});
		if (q.accepted) addText(card, "p", `Tự luận, chấp nhận: ${q.accepted.join(" / ")}`, { className: "correct" });
		addContent(card, "p", q.explanation, q.zh?.explanation, (text) => `Lời giải: ${text}`, { className: "muted" });
		if (!q.zh) addText(card, "p", "Chưa có bản tiếng Trung", { className: "muted" });
		const actions = add(card, "div", "", { className: "row" });
		button(actions, "Sửa", "plain", () => {
			fillQuestionForm(q);
			$("question-form").scrollIntoView({ behavior: "smooth" });
			$("question-text").focus({ preventScroll: true });
		});
		button(actions, "Xóa", "danger", async () => {
			const frame = (text) => `Xóa câu "${text}"? Không thể hoàn tác.`;
			if (!(await confirmAction("Xóa", q.text, q.zh?.text, frame))) return;
			run(async () => {
				await api(`/api/admin/questions/${q.id}`, "DELETE");
				if (editingQuestion === q.id) fillQuestionForm();
				await loadQuestions();
			}, "Đã xóa câu hỏi.");
		});
	}
}

const nonEmptyLines = (text) => text.split("\n").filter((line) => line.trim());

function readChinese() {
	const zh = {
		text: $("zh-text").value,
		options: $("question-type").value === "text" ? [] : nonEmptyLines($("zh-options").value),
		explanation: $("zh-explanation").value,
	};
	return zh.text.trim() || zh.options.length || zh.explanation.trim() ? zh : null;
}

$("question-type").onchange = updateType;
$("add-option").onclick = () => addOption();
$("question-cancel").onclick = () => fillQuestionForm();
$("question-form").onsubmit = (event) => {
	event.preventDefault();
	const rows = [...$("options").children];
	const body = { text: $("question-text").value, explanation: $("question-explanation").value, zh: readChinese() };
	if ($("question-type").value === "text") {
		body.accepted = nonEmptyLines($("question-accepted").value);
	} else {
		body.options = rows.map((row) => row.children[1].value);
		body.answer = rows.findIndex((row) => row.children[0].checked);
	}
	run(async () => {
		if (editingQuestion) await api(`/api/admin/questions/${editingQuestion}`, "PUT", body);
		else await api("/api/admin/questions", "POST", body);
		fillQuestionForm();
		await loadQuestions();
	}, "Đã lưu câu hỏi.");
};

// ---------- Đề thi ----------

function updatePicked() {
	say($("picked"), `Chọn câu hỏi (${$("picker").querySelectorAll(":checked").length} câu)`);
}

function fillExamForm(exam) {
	editingExam = exam?.id ?? null;
	say($("exam-heading"), exam ? "Sửa bản nháp" : "Tạo đề thi");
	$("exam-cancel").hidden = !exam;
	$("exam-title").value = exam?.title ?? "";
	$("exam-title-zh").value = exam?.titleZh ?? "";
	$("picker").textContent = "";
	if (!questions.length) addText($("picker"), "p", "Chưa có câu hỏi nào trong ngân hàng.");
	// Danh sách cũ đến mới, để thứ tự trong đề khớp với thứ tự soạn câu.
	for (const q of [...questions].reverse()) {
		const label = add($("picker"), "label");
		add(label, "input", "", {
			type: "checkbox",
			value: q.id,
			checked: !!exam?.questionIds.includes(q.id),
			onchange: updatePicked,
		});
		label.append(" ");
		addContent(label, "span", q.text, q.zh?.text);
		label.append(" ");
		if (q.accepted) addText(label, "span", "(tự luận)");
	}
	updatePicked();
}

async function loadExams() {
	const [exams, bank] = await Promise.all([api("/api/admin/exams"), api("/api/admin/questions")]);
	questions = bank;
	fillExamForm();
	$("exam-list").textContent = "";
	if (!exams.length) addText($("exam-list"), "p", "Chưa có đề nào.");
	for (const exam of exams) {
		const card = add($("exam-list"), "div", "", { className: "card" });
		const head = add(card, "div", "", { className: "row" });
		addContent(head, "h3", exam.title, exam.titleZh);
		addText(head, "span", exam.published ? "Đã phát hành" : "Bản nháp", { className: exam.published ? "badge live" : "badge" });
		addText(card, "p", `${exam.questionIds.length} câu, ${exam.submissions} lượt nộp`, { className: "muted" });
		if (exam.published) addPublishedActions(card, exam);
		else addDraftActions(card, exam);
	}
}

function addPublishedActions(card, exam) {
	const url = `${location.origin}/exam?id=${exam.id}`;
	const line = add(card, "p");
	addText(line, "span", "Liên kết thi:");
	line.append(" ");
	add(line, "a", url, { href: url, target: "_blank", rel: "noopener", className: "link" });
	const actions = add(card, "div", "", { className: "row" });
	button(actions, "Xem kết quả", "", () => run(() => showResults(exam.id)));
	button(actions, "Chép liên kết", "plain", () => run(() => navigator.clipboard.writeText(url), "Đã chép liên kết."));
}

function addDraftActions(card, exam) {
	const actions = add(card, "div", "", { className: "row" });
	button(actions, "Phát hành", "", async () => {
		const frame = (title) => `Phát hành "${title}"? Sau khi phát hành, đề không sửa hoặc xóa được nữa.`;
		if (!(await confirmAction("Phát hành", exam.title, exam.titleZh, frame))) return;
		run(async () => {
			await api(`/api/admin/exams/${exam.id}/publish`, "POST");
			await loadExams();
		}, "Đã phát hành đề. Hãy gửi liên kết thi cho nhân viên.");
	});
	button(actions, "Sửa", "plain", () => {
		fillExamForm(exam);
		$("exam-form").scrollIntoView({ behavior: "smooth" });
	});
	button(actions, "Xóa", "danger", async () => {
		if (!(await confirmAction("Xóa", exam.title, exam.titleZh, (title) => `Xóa bản nháp "${title}"?`))) return;
		run(async () => {
			await api(`/api/admin/exams/${exam.id}`, "DELETE");
			await loadExams();
		}, "Đã xóa bản nháp.");
	});
}

$("exam-cancel").onclick = () => fillExamForm();
$("exam-form").onsubmit = (event) => {
	event.preventDefault();
	const body = {
		title: $("exam-title").value,
		titleZh: $("exam-title-zh").value.trim(),
		questionIds: [...$("picker").querySelectorAll(":checked")].map((el) => Number(el.value)),
	};
	run(async () => {
		if (editingExam) await api(`/api/admin/exams/${editingExam}`, "PUT", body);
		else await api("/api/admin/exams", "POST", body);
		await loadExams();
	}, "Đã lưu bản nháp. Bấm Phát hành để có liên kết thi.");
};

// ---------- Kết quả ----------

async function showResults(id) {
	const { title, titleZh, questions: heads, rows } = await api(`/api/admin/exams/${id}/results`);
	sayContent($("results-title"), title, titleZh, (text) => `Kết quả: ${text}`);
	say($("results-count"), `${rows.length} lượt nộp. Giờ hiển thị theo GMT+7.`);
	$("csv").href = `/api/admin/exams/${id}/csv`;
	$("results-table").textContent = "";

	const table = add($("results-table"), "table");
	const head = add(add(table, "thead"), "tr");
	for (const text of ["Hạng", "Họ tên", "Thời gian nộp", "Điểm", "Tỷ lệ đúng"]) addText(head, "th", text, { className: "nowrap" });
	heads.forEach((q, i) => addContent(head, "th", q.text, q.zh, (text) => `Câu ${i + 1}: ${text}`, { className: "answer" }));

	const body = add(table, "tbody");
	for (const r of rows) {
		const tr = add(body, "tr");
		add(tr, "td", r.rank);
		add(tr, "td", r.name);
		add(tr, "td", r.submittedAt, { className: "nowrap" });
		add(tr, "td", `${r.score}/${r.total}`);
		add(tr, "td", r.percent);
		for (const a of r.answers) {
			const frame = (label) => `${a.correct ? "✓" : "✗"} ${label}`;
			addContent(tr, "td", a.label, a.labelZh, frame, { className: a.correct ? "correct" : "error" });
		}
	}
	$("exams").hidden = true;
	$("results").hidden = false;
	window.scrollTo(0, 0);
}

// CSV theo ngôn ngữ đang chọn lúc bấm tải.
$("csv").onclick = () => {
	$("csv").search = `?lang=${lang}`;
};

// ---------- Đăng nhập và điều hướng ----------

$("login").onsubmit = (event) => {
	event.preventDefault();
	run(async () => {
		await api("/api/admin/login", "POST", { password: $("password").value });
		$("password").value = "";
		await show("questions");
	});
};
$("logout").onclick = () =>
	run(async () => {
		await api("/api/admin/logout", "POST");
		showLogin();
	}, "Đã đăng xuất.");
$("back").onclick = () => run(() => show("exams"));
for (const b of document.querySelectorAll("[data-view]")) b.onclick = () => run(() => show(b.dataset.view));

fillQuestionForm();
api("/api/admin/session").then(
	() => run(() => show("questions")),
	(e) => {
		showLogin();
		if (e.status !== 401) say($("error"), e.message);
	},
);
