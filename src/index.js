// Đáp án và giải thích chỉ nằm ở máy chủ, không gửi kèm câu hỏi.
const QUESTIONS = [
	{
		id: "q1",
		text: "Ở nhiệt độ nào thì độ C và độ F bằng nhau?",
		options: { a: "-32°C (-32°F)", b: "-40°C (-40°F)", c: "0°C (0°F)" },
		answer: "b",
		explanation: "Theo công thức °F = °C × 1,8 + 32, khi °C = -40 thì °F = -72 + 32 = -40.",
	},
	{
		id: "q2",
		text: "Kim loại nào ở dạng lỏng tại nhiệt độ phòng?",
		options: { a: "Thủy ngân (Hg)", b: "Bạc (Ag)", c: "Chì (Pb)" },
		answer: "a",
		explanation:
			"Thủy ngân nóng chảy ở khoảng -39°C nên là chất lỏng ở nhiệt độ phòng. Chì nóng chảy ở khoảng 327°C, còn bạc ở khoảng 962°C.",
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
	},
];

function getQuestions() {
	// Chỉ lấy 3 trường này, không trả về answer và explanation.
	return Response.json(QUESTIONS.map(({ id, text, options }) => ({ id, text, options })));
}

async function grade(request) {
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

	const wrong = QUESTIONS.filter((q) => answers[q.id] !== q.answer).map((q) => ({
		id: q.id,
		text: q.text,
		yourAnswer: q.options[answers[q.id]],
		correctAnswer: q.options[q.answer],
		explanation: q.explanation,
	}));

	return Response.json({ score: QUESTIONS.length - wrong.length, total: QUESTIONS.length, wrong });
}

export default {
	async fetch(request) {
		const { pathname } = new URL(request.url);
		if (pathname === "/api/questions" && request.method === "GET") return getQuestions();
		if (pathname === "/api/grade" && request.method === "POST") return grade(request);
		return Response.json({ error: "Không tìm thấy." }, { status: 404 });
	},
};
