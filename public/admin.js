import { $, add, api } from "/common.js";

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
	$("error").textContent = $("notice").textContent = "";
	try {
		await action();
		$("notice").textContent = notice;
	} catch (e) {
		if (e.status === 401) showLogin();
		$("error").textContent = e.message;
		$("error").scrollIntoView({ block: "nearest" });
	}
}

function button(parent, text, className, onClick) {
	return add(parent, "button", text, { type: "button", className, onclick: onClick });
}

function confirmAction(text, yes) {
	$("confirm-text").textContent = text;
	$("confirm-yes").textContent = yes;
	$("confirm").returnValue = "";
	$("confirm").showModal();
	return new Promise((resolve) => {
		$("confirm").addEventListener("close", () => resolve($("confirm").returnValue === "yes"), { once: true });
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
		radio.setAttribute("aria-label", `Đáp án đúng là ${LETTERS[i]}`);
		text.placeholder = `Lựa chọn ${LETTERS[i]}`;
		text.setAttribute("aria-label", `Lựa chọn ${LETTERS[i]}`);
		remove.disabled = rows.length <= 2;
	});
	$("add-option").disabled = rows.length >= 6;
}

// Tắt nhóm ô đang ẩn để trình duyệt không bắt điền chúng.
function updateType() {
	const isText = $("question-type").value === "text";
	$("choice-fields").hidden = $("choice-fields").disabled = isText;
	$("text-fields").hidden = $("text-fields").disabled = !isText;
}

function fillQuestionForm(q) {
	editingQuestion = q?.id ?? null;
	$("question-heading").textContent = q ? "Sửa câu hỏi" : "Thêm câu hỏi";
	$("question-cancel").hidden = !q;
	$("question-text").value = q?.text ?? "";
	$("question-explanation").value = q?.explanation ?? "";
	$("question-type").value = q?.accepted ? "text" : "choice";
	$("question-accepted").value = q?.accepted?.join("\n") ?? "";
	$("options").textContent = "";
	const options = q && !q.accepted ? q.options : ["", "", ""];
	options.forEach((text, i) => addOption(text, !q?.accepted && i === q?.answer));
	updateType();
}

async function loadQuestions() {
	questions = await api("/api/admin/questions");
	$("question-count").textContent = `Ngân hàng câu hỏi (${questions.length})`;
	$("question-list").textContent = "";
	for (const q of questions) {
		const card = add($("question-list"), "div", "", { className: "card" });
		add(card, "h3", q.text);
		q.options.forEach((o, i) =>
			add(card, "p", `${LETTERS[i]}. ${o}${i === q.answer ? " ✓" : ""}`, { className: i === q.answer ? "correct" : "" }),
		);
		if (q.accepted) add(card, "p", `Tự luận, chấp nhận: ${q.accepted.join(" / ")}`, { className: "correct" });
		add(card, "p", `Lời giải:${q.explanation}`, { className: "muted" });
		const actions = add(card, "div", "", { className: "row" });
		button(actions, "Sửa", "plain", () => {
			fillQuestionForm(q);
			$("question-form").scrollIntoView({ behavior: "smooth" });
			$("question-text").focus({ preventScroll: true });
		});
		button(actions, "Xóa", "danger", async () => {
			if (!(await confirmAction(`Xóa câu "${q.text}"? Không thể hoàn tác.`, "Xóa"))) return;
			run(async () => {
				await api(`/api/admin/questions/${q.id}`, "DELETE");
				if (editingQuestion === q.id) fillQuestionForm();
				await loadQuestions();
			}, "Đã xóa câu hỏi.");
		});
	}
}

$("question-type").onchange = updateType;
$("add-option").onclick =() => addOption();
$("question-cancel").onclick = () => fillQuestionForm();
$("question-form").onsubmit = (event) => {
	event.preventDefault();
	const rows = [...$("options").children];
	const body = { text: $("question-text").value, explanation: $("question-explanation").value };
	if ($("question-type").value === "text") {
		body.accepted = $("question-accepted").value.split("\n").filter((line) => line.trim());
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
	$("picked").textContent = $("picker").querySelectorAll(":checked").length;
}

function fillExamForm(exam) {
	editingExam = exam?.id ?? null;
	$("exam-heading").textContent = exam ? "Sửa bản nháp" : "Tạo đề thi";
	$("exam-cancel").hidden = !exam;
	$("exam-title").value = exam?.title ?? "";
	$("picker").textContent = questions.length ? "" : "Chưa có câu hỏi nào trong ngân hàng.";
	// Danh sách cũ đến mới, để thứ tự trong đề khớp với thứ tự soạn câu.
	for (const q of [...questions].reverse()) {
		const label = add($("picker"), "label");
		add(label, "input", "", {
			type: "checkbox",
			value: q.id,
			checked: !!exam?.questionIds.includes(q.id),
			onchange: updatePicked,
		});
		label.append(` ${q.text}${q.accepted ? " (tự luận)" : ""}`);
	}
	updatePicked();
}

async function loadExams() {
	const [exams, bank] = await Promise.all([api("/api/admin/exams"), api("/api/admin/questions")]);
	questions = bank;
	fillExamForm();
	$("exam-list").textContent = exams.length ? "" : "Chưa có đề nào.";
	for (const exam of exams) {
		const card = add($("exam-list"), "div", "", { className: "card" });
		const head = add(card, "div", "", { className: "row" });
		add(head, "h3", exam.title);
		add(head, "span", exam.published ? "Đã phát hành" : "Bản nháp", { className: exam.published ? "badge live" : "badge" });
		add(card, "p", `${exam.questionIds.length} câu, ${exam.submissions} lượt nộp`, { className: "muted" });
		if (exam.published) addPublishedActions(card, exam);
		else addDraftActions(card, exam);
	}
}

function addPublishedActions(card, exam) {
	const url = `${location.origin}/exam?id=${exam.id}`;
	const line = add(card, "p", "Liên kết thi: ");
	add(line, "a", url, { href: url, target: "_blank", rel: "noopener", className: "link" });
	const actions = add(card, "div", "", { className: "row" });
	button(actions, "Xem kết quả", "", () => run(() => showResults(exam.id)));
	button(actions, "Chép liên kết", "plain", () => run(() => navigator.clipboard.writeText(url), "Đã chép liên kết."));
}

function addDraftActions(card, exam) {
	const actions = add(card, "div", "", { className: "row" });
	button(actions, "Phát hành", "", async () => {
		const text = `Phát hành "${exam.title}"? Sau khi phát hành, đề không sửa hoặc xóa được nữa.`;
		if (!(await confirmAction(text, "Phát hành"))) return;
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
		if (!(await confirmAction(`Xóa bản nháp "${exam.title}"?`, "Xóa"))) return;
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
	const { title, questions: texts, rows } = await api(`/api/admin/exams/${id}/results`);
	$("results-title").textContent = `Kết quả: ${title}`;
	$("results-count").textContent = `${rows.length} lượt nộp. Giờ hiển thị theo GMT+7.`;
	$("csv").href = `/api/admin/exams/${id}/csv`;
	$("results-table").textContent = "";

	const table = add($("results-table"), "table");
	const head = add(add(table, "thead"), "tr");
	for (const text of ["Hạng", "Họ tên", "Thời gian nộp", "Điểm", "Tỷ lệ đúng"]) add(head, "th", text, { className: "nowrap" });
	texts.forEach((text, i) => add(head, "th", `Câu ${i + 1}: ${text}`, { className: "answer" }));

	const body = add(table, "tbody");
	for (const r of rows) {
		const tr = add(body, "tr");
		add(tr, "td", r.rank);
		add(tr, "td", r.name);
		add(tr, "td", r.submittedAt, { className: "nowrap" });
		add(tr, "td", `${r.score}/${r.total}`);
		add(tr, "td", r.percent);
		for (const a of r.answers) add(tr, "td", `${a.correct ? "✓" : "✗"} ${a.label}`, { className: a.correct ? "correct" : "error" });
	}
	$("exams").hidden = true;
	$("results").hidden = false;
	window.scrollTo(0, 0);
}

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
		if (e.status !== 401) $("error").textContent = e.message;
	},
);
