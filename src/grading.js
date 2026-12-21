// Câu tự luận có danh sách accepted; câu trắc nghiệm có options và answer.

// Bỏ khác biệt không quan trọng: hoa/thường, khoảng trắng, dấu câu, ký tự toàn chiều rộng.
// Giữ dấu . , : nằm giữa hai chữ số (1.5 khác 15) và dấu trừ (-5 khác 5).
export function normalizeAnswer(text) {
	return text
		.normalize("NFKC")
		.toLowerCase()
		.replace(/(?<!\d)[.,:]|[.,:](?!\d)/g, "")
		.replace(/[\s。、!?;"'“”‘’]/g, "");
}

export function isCorrect(question, answer) {
	if (!question.accepted) return answer === question.answer;
	const given = normalizeAnswer(answer);
	return question.accepted.some((a) => normalizeAnswer(a) === given);
}
