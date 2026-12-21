import { describe, expect, it } from "vitest";
import { toChinese, ZH } from "../public/zh.js";
import adminHtml from "../public/admin.html?raw";
import adminUi from "../public/admin.js?raw";
import common from "../public/common.js?raw";
import examHtml from "../public/exam.html?raw";
import indexHtml from "../public/index.html?raw";
import admin from "../src/admin.js?raw";
import auth from "../src/auth.js?raw";
import exam from "../src/exam.js?raw";
import http from "../src/http.js?raw";
import index from "../src/index.js?raw";
import quiz from "../src/quiz.js?raw";

const VIETNAMESE = /[à-ỹđ]/i;
const htmlTexts = [adminHtml, examHtml, indexHtml].flatMap((html) =>
	[...html.matchAll(/ data-vi(?: [a-z]+)*>([^<]+)</g)].map((m) => m[1]),
);
// Mọi chuỗi có dấu tiếng Việt trong mã, thay ${...} bằng một số.
const strings = (code) =>
	[...code.replace(/^\s*\/\/.*$/gm, "").matchAll(/"([^"\n]*)"|`([^`]*)`/g)]
		.map((m) => (m[1] ?? m[2]).replace(/\$\{[^}]*\}/g, "1"))
		.filter((s) => VIETNAMESE.test(s));
const errors = [admin, auth, exam, http, index, quiz].flatMap((code) =>
	[...code.matchAll(/(?:HttpError\(\d+, |error: )("[^"\n]*"|`[^`]*`)/g)].flatMap((m) => strings(m[1])),
);
const scripts = [examHtml, indexHtml].map((html) => html.slice(html.indexOf("<script"))).join("\n");

describe("bản dịch tiếng Trung", () => {
	const texts = [...new Set([...htmlTexts, ...strings(adminUi), ...strings(common), ...strings(scripts), ...errors])];

	it("tìm thấy đủ câu để kiểm tra", () => {
		expect(htmlTexts.length).toBeGreaterThan(30);
		expect(errors.length).toBeGreaterThan(20);
		expect(texts.length).toBeGreaterThan(80);
	});

	it.each(texts)("có bản dịch: %s", (text) => {
		expect(toChinese(text)).not.toBe(text);
	});

	it("hai bên có cùng số phần thay đổi", () => {
		const count = (s) => s.match(/\{(n|label)?\}/g)?.length ?? 0;
		for (const [vi, zh] of Object.entries(ZH)) expect(count(zh), vi).toBe(count(vi));
	});

	it.each([
		["Vui lòng nhập họ tên.", "请填写姓名。"],
		["Vui lòng nhập họ tên. Bạn chưa trả lời câu 1, 3.", "请填写姓名。以下题目尚未作答：1, 3。"],
		["Vui lòng nhập lựa chọn B.", "请填写选项 B。"],
		["Phần tên đề tối đa 200 ký tự.", "考试名称最多 200 个字符。"],
		["Câu 1: Xin chào. Bạn là ai?", "第 1 题：Xin chào. Bạn là ai?"],
		["Câu 2. Dịch: a. b", "第 2 题：Dịch: a. b"],
		["Điểm của Bình: 2/3", "Bình 的得分：2/3"],
		["Giải thích: dòng 1\ndòng 2 $& {}", "解析：dòng 1\ndòng 2 $& {}"],
	])("%s", (vi, zh) => {
		expect(toChinese(vi)).toBe(zh);
	});
});
