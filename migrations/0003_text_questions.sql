-- Câu tự luận: danh sách câu trả lời được chấp nhận (JSON). NULL nghĩa là câu trắc nghiệm.
ALTER TABLE questions ADD COLUMN accepted TEXT;
