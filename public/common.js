export const $ = (id) => document.getElementById(id);

// Dùng textContent để nội dung luôn hiển thị dạng chữ, không bị chạy như HTML.
export function add(parent, tag, text = "", props = {}) {
	const el = document.createElement(tag);
	el.textContent = text;
	Object.assign(el, props);
	parent.append(el);
	return el;
}

export async function api(url, method = "GET", body) {
	let res;
	try {
		res = await fetch(url, {
			method,
			headers: body && { "Content-Type": "application/json" },
			body: body && JSON.stringify(body),
		});
	} catch {
		throw new Error("Không kết nối được máy chủ. Vui lòng thử lại.");
	}
	const data = await res.json().catch(() => null);
	if (!res.ok || !data) {
		const error = new Error(data?.error || `Máy chủ gặp lỗi (${res.status}).`);
		error.status = res.status;
		throw error;
	}
	return data;
}
