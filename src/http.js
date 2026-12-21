export class HttpError extends Error {
	constructor(status, message) {
		super(message);
		this.status = status;
	}
}

export function json(data, status = 200, headers = {}) {
	return Response.json(data, { status, headers: { "Cache-Control": "no-store", ...headers } });
}

export async function readJson(request) {
	const body = await request.json().catch(() => null);
	if (!body || typeof body !== "object") throw new HttpError(400, "Dữ liệu JSON không hợp lệ.");
	return body;
}

// Trả về chuỗi đã bỏ khoảng trắng thừa, báo lỗi nếu trống hoặc quá dài.
export function requireText(value, label, max) {
	const text = typeof value === "string" ? value.trim() : "";
	if (!text) throw new HttpError(400, `Vui lòng nhập ${label}.`);
	if (text.length > max) throw new HttpError(400, `Phần ${label} tối đa ${max} ký tự.`);
	return text;
}
