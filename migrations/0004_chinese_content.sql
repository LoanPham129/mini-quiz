-- Bản tiếng Trung không bắt buộc. NULL nghĩa là dùng nội dung gốc.
-- questions.zh là JSON {text, options, explanation}, options cùng thứ tự với bản gốc.
ALTER TABLE questions ADD COLUMN zh TEXT;
ALTER TABLE exams ADD COLUMN title_zh TEXT;

UPDATE questions SET zh = '{"text":"在什么温度下，摄氏度和华氏度的数值相等？","options":["-32°C (-32°F)","-40°C (-40°F)","0°C (0°F)"],"explanation":"根据公式 °F = °C × 1.8 + 32，当 °C = -40 时，°F = -72 + 32 = -40。"}'
	WHERE text = 'Ở nhiệt độ nào thì độ C và độ F bằng nhau?' AND options = '["-32°C (-32°F)","-40°C (-40°F)","0°C (0°F)"]';
UPDATE questions SET zh = '{"text":"哪种金属在室温下呈液态？","options":["汞（Hg）","银（Ag）","铅（Pb）"],"explanation":"汞的熔点约为 -39°C，因此在室温下是液体。"}'
	WHERE text = 'Kim loại nào ở dạng lỏng tại nhiệt độ phòng?' AND options = '["Thủy ngân (Hg)","Bạc (Ag)","Chì (Pb)"]';
UPDATE questions SET zh = '{"text":"雨后出现彩虹是由哪种光学现象造成的？","options":["雨后空气分子对光的散射。","光穿过云层缝隙时的衍射。","光在雨滴中的反射和折射。"],"explanation":"光进入水滴时发生折射，在内壁反射，离开水滴时再次折射。"}'
	WHERE text = 'Cầu vồng xuất hiện sau mưa là do hiện tượng ánh sáng nào?' AND options = '["Tán xạ ánh sáng bởi các phân tử không khí sau mưa.","Nhiễu xạ ánh sáng qua khe hở giữa các đám mây.","Phản xạ và khúc xạ ánh sáng qua các giọt nước mưa."]';
UPDATE questions SET zh = '{"text":"太阳系中最大的行星是哪一颗？","options":["土星","木星","海王星"],"explanation":"木星直径约 143,000 公里，是太阳系中最大的行星。"}'
	WHERE text = 'Hành tinh nào lớn nhất trong Hệ Mặt Trời?' AND options = '["Sao Thổ","Sao Mộc","Sao Hải Vương"]';
UPDATE questions SET zh = '{"text":"空气中含量最高的气体是什么？","options":["氮气","氧气","二氧化碳"],"explanation":"氮气约占干燥空气体积的 78%，氧气约占 21%。"}'
	WHERE text = 'Khí nào chiếm tỷ lệ lớn nhất trong không khí?' AND options = '["Nitơ","Oxy","Cacbonic"]';
UPDATE questions SET zh = '{"text":"人体的哪个器官将血液输送到全身？","options":["肺","肝","心脏"],"explanation":"心脏通过收缩，将血液经血管输送到全身。"}'
	WHERE text = 'Cơ quan nào của người bơm máu đi khắp cơ thể?' AND options = '["Phổi","Gan","Tim"]';

-- Đề đã phát hành: chỉ thêm bản dịch vào những câu có nội dung gốc còn khớp với ngân hàng.
UPDATE exams SET questions = (
	SELECT json_group_array(
		json(CASE WHEN b.zh IS NULL THEN q.value ELSE json_set(q.value, '$.zh', json(b.zh)) END)
		ORDER BY q.key
	)
	FROM json_each(exams.questions) AS q
	LEFT JOIN questions AS b
		ON b.id = q.value ->> 'id' AND b.text = q.value ->> 'text' AND b.options = q.value ->> 'options'
) WHERE questions IS NOT NULL;
