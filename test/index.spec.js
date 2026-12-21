import { describe, it, expect } from "vitest";
import worker from "../src";

const call = (path, options) => worker.fetch(new Request(`http://example.com${path}`, options));
const grade = (body) => call("/api/grade", { method: "POST", body });

describe("mini-quiz API", () => {
	it("chỉ trả về câu hỏi, lựa chọn (hai ngôn ngữ) và không lộ đáp án", async () => {
		const questions = await (await call("/api/questions")).json();
		expect(questions.length).toBeGreaterThanOrEqual(3);
		for (const q of questions) {
			expect(Object.keys(q).sort()).toEqual(["id", "options", "text", "zh"]);
			expect(Object.keys(q.zh).sort()).toEqual(["options", "text"]);
			expect(Object.keys(q.zh.options)).toEqual(Object.keys(q.options));
		}
	});

	it("chấm đúng bài đạt điểm tối đa", async () => {
		const res = await grade(JSON.stringify({ answers: { q1: "b", q2: "a", q3: "c" } }));
		expect(await res.json()).toEqual({ score: 3, total: 3, wrong: [] });
	});

	it("giải thích câu sai", async () => {
		const res = await grade(JSON.stringify({ answers: { q1: "a", q2: "a", q3: "c" } }));
		const result = await res.json();
		expect(result.score).toBe(2);
		expect(result.wrong).toHaveLength(1);
		expect(result.wrong[0]).toMatchObject({ id: "q1", yourAnswer: "-32°C (-32°F)", correctAnswer: "-40°C (-40°F)" });
		expect(result.wrong[0].explanation).toBeTruthy();
		expect(result.wrong[0].zh.explanation).toContain("根据公式");
	});

	it.each(["not json", "null", "{}", '{"answers":{"q1":"b"}}', '{"answers":{"q1":"z","q2":"a","q3":"c"}}'])(
		"từ chối dữ liệu không hợp lệ: %s",
		async (body) => {
			const res = await grade(body);
			expect(res.status).toBe(400);
			expect((await res.json()).error).toBeTruthy();
		},
	);
});
