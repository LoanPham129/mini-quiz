import { handleAdmin } from "./admin.js";
import { login, logout, requireAdmin } from "./auth.js";
import { getExam, submitExam } from "./exam.js";
import { HttpError, json } from "./http.js";
import { getQuestions, grade } from "./quiz.js";

async function route(request, env) {
	const { pathname, origin } = new URL(request.url);
	const { method } = request;

	// Chặn trang web khác gửi lệnh thay cho quản trị viên đang đăng nhập.
	const from = request.headers.get("Origin");
	if (method !== "GET" && from && from !== origin) throw new HttpError(403, "Yêu cầu bị từ chối.");

	// Bài mẫu ở trang chủ
	if (pathname === "/api/questions" && method === "GET") return getQuestions();
	if (pathname === "/api/grade" && method === "POST") return grade(request);

	// Thí sinh
	const exam = pathname.match(/^\/api\/exams\/([a-z0-9]+)(\/submissions)?$/);
	if (exam && !exam[2] && method === "GET") return getExam(env, exam[1]);
	if (exam && exam[2] && method === "POST") return submitExam(request, env, exam[1]);

	// Quản trị: mọi đường dẫn sau dòng requireAdmin đều cần đăng nhập
	if (pathname === "/api/admin/login" && method === "POST") return login(request, env);
	if (pathname.startsWith("/api/admin/")) {
		await requireAdmin(request, env);
		if (pathname === "/api/admin/logout" && method === "POST") return logout(request, env);
		return handleAdmin(request, env, pathname.slice("/api/admin/".length).split("/"));
	}

	throw new HttpError(404, "Không tìm thấy.");
}

export default {
	async fetch(request, env) {
		try {
			return await route(request, env);
		} catch (e) {
			if (e instanceof HttpError) return json({ error: e.message }, e.status);
			console.error(e);
			return json({ error: "Máy chủ gặp lỗi. Vui lòng thử lại." }, 500);
		}
	},
};
