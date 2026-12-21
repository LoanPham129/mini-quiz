// Bài mẫu ở trang chủ (/), giữ nguyên từ phiên bản trước, thêm bản tiếng Trung (zh).
// Đáp án và giải thích chỉ nằm ở máy chủ, không gửi kèm câu hỏi.
const QUESTIONS = [
	{
		id: "q1",
		text: "Ở nhiệt độ nào thì độ C và độ F bằng nhau?",
		options: { a: "-32°C (-32°F)", b: "-40°C (-40°F)", c: "0°C (0°F)" },
		answer: "b",
		explanation: "Theo công thức °F = °C × 1,8 + 32, khi °C = -40 thì °F = -72 + 32 = -40.",
		zh: {
			text: "在什么温度下，摄氏度和华氏度的数值相等？",
			options: { a: "-32°C (-32°F)", b: "-40°C (-40°F)", c: "0°C (0°F)" },
			explanation: "根据公式 °F = °C × 1.8 + 32，当 °C = -40 时，°F = -72 + 32 = -40。",
		},
	},
	{
		id: "q2",
		text: "Kim loại nào ở dạng lỏng tại nhiệt độ phòng?",
		options: { a: "Thủy ngân (Hg)", b: "Bạc (Ag)", c: "Chì (Pb)" },
		answer: "a",
		explanation:
			"Thủy ngân nóng chảy ở khoảng -39°C nên là chất lỏng ở nhiệt độ phòng. Chì nóng chảy ở khoảng 327°C, còn bạc ở khoảng 962°C.",
		zh: {
			text: "哪种金属在室温下呈液态？",
			options: { a: "汞（Hg）", b: "银（Ag）", c: "铅（Pb）" },
			explanation: "汞的熔点约为 -39°C，因此在室温下是液体。铅的熔点约为 327°C，银约为 962°C。",
		},
	},
	{
		id: "q3",
		text: "Cầu vồng xuất hiện sau mưa là do hiện tượng ánh sáng nào?",
		options: {
			a: "Tán xạ ánh sáng bởi các phân tử không khí sau mưa.",
			b: "Nhiễu xạ ánh sáng qua khe hở giữa các đám mây.",
			c: "Phản xạ và khúc xạ ánh sáng qua các giọt nước mưa.",
		},
		answer: "c",
		explanation:
			"Ánh sáng khúc xạ khi vào giọt nước, phản xạ ở mặt trong rồi khúc xạ lần nữa khi ra ngoài. Mỗi màu lệch một góc khác nhau nên ánh sáng trắng tách thành dải màu.",
		zh: {
			text: "雨后出现彩虹是由哪种光学现象造成的？",
			options: {
				a: "雨后空气分子对光的散射。",
				b: "光穿过云层缝隙时的衍射。",
				c: "光在雨滴中的反射和折射。",
			},
			explanation: "光进入水滴时发生折射，在内壁反射，离开水滴时再次折射。不同颜色的偏折角度不同，因此白光被分解成彩色光带。",
		},
	},
];

export function getQuestions() {
	// Chỉ lấy câu hỏi và lựa chọn, không trả về answer và explanation.
	return Response.json(
		QUESTIONS.map(({ id, text, options, zh }) => ({ id, text, options, zh: { text: zh.text, options: zh.options } })),
	);
}

export async function grade(request) {
	let body;
	try {
		body = await request.json();
	} catch {
		return Response.json({ error: "Dữ liệu JSON không hợp lệ." }, { status: 400 });
	}

	const answers = body?.answers;
	const complete = answers && QUESTIONS.every((q) => Object.keys(q.options).includes(answers[q.id]));
	if (!complete) {
		return Response.json({ error: "Vui lòng trả lời đầy đủ các câu hỏi." }, { status: 400 });
	}

	const explain = (q, { text, options, explanation }) => ({
		text,
		yourAnswer: options[answers[q.id]],
		correctAnswer: options[q.answer],
		explanation,
	});
	const wrong = QUESTIONS.filter((q) => answers[q.id] !== q.answer).map((q) => ({
		id: q.id,
		...explain(q, q),
		zh: explain(q, q.zh),
	}));

	return Response.json({ score: QUESTIONS.length - wrong.length, total: QUESTIONS.length, wrong });
}
