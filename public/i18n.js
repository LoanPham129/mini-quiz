import { toChinese } from "/zh.js";

const ATTRIBUTES = ["placeholder", "aria-label"];

function savedLanguage() {
	try {
		return localStorage.getItem("lang");
	} catch {
		return null; // Trình duyệt chặn lưu trữ
	}
}

// Ưu tiên lựa chọn trước đó, sau đó đến ngôn ngữ của trình duyệt.
export let lang = savedLanguage() ?? (navigator.language.startsWith("zh") ? "zh" : "vi");

const t = (vi) => (lang === "zh" ? toChinese(vi) : vi);

// Hiện một câu của giao diện và nhớ câu gốc để đổi ngôn ngữ tại chỗ, không mất bài đang làm.
// Chỉ dùng cho phần tử không có phần tử con.
export function say(el, vi, attribute) {
	if (attribute) {
		el.setAttribute(`data-vi-${attribute}`, vi);
		el.setAttribute(attribute, t(vi));
	} else {
		delete el.dataset.zh;
		el.dataset.vi = vi;
		el.textContent = t(vi);
	}
	return el;
}

// Hiện nội dung do quản trị viên soạn. Không có bản tiếng Trung thì giữ bản gốc.
// frame ghép nội dung vào một câu của giao diện, ví dụ (text) => `Lời giải: ${text}`.
export function sayContent(el, original, zh, frame) {
	el.dataset.vi = frame ? frame(original) : original;
	el.dataset.zh = frame ? toChinese(frame(zh || original)) : zh || original;
	el.textContent = lang === "zh" ? el.dataset.zh : el.dataset.vi;
	return el;
}

const toggle = document.createElement("button");
toggle.type = "button";
toggle.className = "lang";

function refresh() {
	document.documentElement.lang = lang === "zh" ? "zh-CN" : "vi";
	for (const el of document.querySelectorAll("[data-vi]")) {
		el.textContent = lang === "zh" ? (el.dataset.zh ?? toChinese(el.dataset.vi)) : el.dataset.vi;
	}
	for (const name of ATTRIBUTES) {
		for (const el of document.querySelectorAll(`[data-vi-${name}]`)) say(el, el.getAttribute(`data-vi-${name}`), name);
	}
	toggle.textContent = lang === "zh" ? "Tiếng Việt" : "中文";
	toggle.lang = lang === "zh" ? "vi" : "zh-CN";
}

toggle.onclick = () => {
	lang = lang === "zh" ? "vi" : "zh";
	try {
		localStorage.setItem("lang", lang);
	} catch {
		// Không lưu được thì vẫn đổi cho lần xem này.
	}
	refresh();
};

// Trong HTML chỉ cần ghi data-vi, câu gốc lấy từ nội dung phần tử.
for (const el of document.querySelectorAll("[data-vi='']")) el.dataset.vi = el.textContent;
document.body.prepend(toggle);
refresh();
