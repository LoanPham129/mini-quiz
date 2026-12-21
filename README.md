# Mini Quiz

Hệ thống thi cho đào tạo nội bộ, chạy trên Cloudflare Workers và D1.
公司内部培训考试系统，运行于 Cloudflare Workers 和 D1 数据库。

| Trang / 页面 | Địa chỉ |
|---|---|
| Quản trị / 管理后台 | https://mini-quiz.loanpham129.workers.dev/admin |
| Bài thi / 考试 | `/exam?id=<mã đề>`, lấy trong trang quản trị sau khi phát hành |
| Bài mẫu ban đầu / 原答题页 | https://mini-quiz.loanpham129.workers.dev |

## Cách dùng / 使用方法

**Người phụ trách đào tạo (培训负责人)**

1. Mở `/admin` và đăng nhập.
2. **Ngân hàng câu hỏi:** thêm, sửa, xóa câu hỏi. Câu trắc nghiệm có 2–6 lựa chọn và một đáp án đúng. Câu tự luận (简答题) có một hoặc nhiều đáp án được chấp nhận. Câu nào cũng cần lời giải.
3. **Đề thi và kết quả:** đặt tên đề, chọn câu, lưu bản nháp rồi bấm **Phát hành**. Chép liên kết gửi cho nhân viên.
4. Bấm **Xem kết quả** để xem từng lượt nộp, thứ hạng và **Xuất CSV**.

**Nhân viên (员工):** mở liên kết, nhập họ tên, trả lời hết rồi nộp bài. Kết quả và lời giải câu sai hiện ngay. Bấm **Làm lại** để làm lượt mới.

**Đổi ngôn ngữ (切换语言):** nút **中文 / Tiếng Việt** ở góc trên bên phải mỗi trang. Lần đầu mở, trang theo ngôn ngữ của trình duyệt. Tên đề, câu hỏi, lựa chọn, lời giải và CSV đổi theo nếu người soạn đã nhập **Bản tiếng Trung** (中文版本) trước khi phát hành; phần nào chưa có thì hiện nội dung gốc. Hệ thống không tự dịch.

## Quy tắc / 规则

- Đề đã phát hành không sửa hoặc xóa được. Nội dung được chụp lại lúc phát hành, nên sửa ngân hàng câu hỏi không làm đổi đề và điểm cũ.
- Mỗi câu 1 điểm. Câu tự luận được máy so với các đáp án được chấp nhận, bỏ qua hoa/thường, khoảng trắng và dấu câu. Câu đúng nhưng viết khác các đáp án đó bị tính sai.
- Mỗi lượt nộp được lưu riêng. Xếp hạng theo điểm, bằng điểm thì đồng hạng: 1, 1, 3.
- Thời gian hiển thị theo GMT+7 (Việt Nam), sớm hơn 1 giờ so với đồng hồ Malaysia.
- Nhân viên không cần tài khoản: ai có liên kết đều làm bài được, và họ tên do người làm tự nhập.

## Cấu trúc / 代码结构

| Tệp | Nội dung |
|---|---|
| `src/index.js` | Định tuyến và chặn truy cập quản trị khi chưa đăng nhập |
| `src/auth.js` | Đăng nhập, phiên làm việc 8 giờ, khóa 15 phút sau 10 lần sai |
| `src/admin.js` | Câu hỏi, đề thi, kết quả, CSV |
| `src/exam.js` | Phát đề (không kèm đáp án), chấm và lưu bài |
| `src/grading.js` | So câu trả lời với đáp án |
| `src/quiz.js` | Bài mẫu ban đầu |
| `public/` | Giao diện HTML/CSS/JS thuần |
| `public/i18n.js`, `public/zh.js` | Nút đổi ngôn ngữ và bản dịch tiếng Trung |
| `migrations/` | Cấu trúc cơ sở dữ liệu và 6 câu hỏi mẫu |
| `test/` | Kiểm tra tự động |

## Phiên bản môi trường / 环境版本

| Công cụ | Phiên bản |
|---|---|
| Windows | 11 (10.0.26300) |
| Git | 2.56.1.windows.2 |
| Node.js | 26.15.1 |
| npm | 11.21.3 |
| Wrangler | 4.176.0 (cài theo dự án) |

## Cài đặt / 安装

Cần có [Git](https://git-scm.com/downloads) và [Node.js](https://nodejs.org/).

```
git clone https://github.com/LoanPham129/mini-quiz.git
cd mini-quiz
npm ci
```

Trên Windows, nếu `wrangler dev` không khởi động được, hãy cài Microsoft Visual C++ Runtime:

```
winget install --id Microsoft.VCRedist.2015+.x64 -e
```

## Chạy trên máy / 本地运行

Chép `.dev.vars.example` thành `.dev.vars`. Tệp này chứa mật khẩu quản trị chỉ dùng khi chạy trên máy.

```
npx wrangler d1 migrations apply mini-quiz-db --local
npx wrangler dev
```

Chạy kiểm tra tự động:

```
npx vitest run
```

## Triển khai / 部署

Lần đầu:

```
npx wrangler login
npx wrangler d1 create mini-quiz-db --location apac
```

Ghi `database_id` nhận được vào `d1_databases` trong `wrangler.jsonc`, rồi chạy:

```
npx wrangler d1 migrations apply mini-quiz-db --remote
npx wrangler deploy
npx wrangler secret put ADMIN_PASSWORD
```

Lệnh cuối yêu cầu nhập mật khẩu quản trị. Hãy dùng mật khẩu dài và riêng biệt, không ghi vào mã nguồn. Chạy lại lệnh này để đổi mật khẩu; mọi phiên đăng nhập cũ sẽ bị hủy.

Các lần sau chỉ cần `npx wrangler deploy`. Nếu có tệp mới trong `migrations/`, chạy lệnh `migrations apply` trước. Dữ liệu nằm trong D1 nên deploy lại không làm mất lịch sử.

## Kiểm chứng gợi ý của Claude / 如何验证 Claude 的建议

Claude viết code và hướng dẫn các bước. Các gợi ý được kiểm chứng bằng cách chạy thật, không chỉ đọc code:

| Điều cần kiểm chứng | Cách kiểm chứng |
|---|---|
| Thêm, sửa, xóa câu hỏi | Tạo một câu thử trong `/admin`, sửa rồi xóa |
| Hai đề tách biệt | Phát hành đề A và B, mỗi đề 3 câu khác nhau, mở từng liên kết |
| Không lộ đáp án trước khi nộp | F12 → Network, xem phản hồi `/api/exams/<mã đề>`: chỉ có câu hỏi và lựa chọn, không có `answer`, `accepted`, `explanation` |
| Chấm điểm và xếp hạng | Đề A: An 3/3, Bình 2/3 rồi 3/3. Kết quả phải là hạng 1, 1, 3 và 66.7% |
| CSV khớp trang quản trị | Xuất CSV đề A, so họ tên, giờ, điểm, tỷ lệ và hạng |
| Phân quyền | Mở `/api/admin/exams` khi chưa đăng nhập: phải nhận lỗi 401 |
| Lịch sử còn nguyên | Đăng xuất, đăng nhập lại, deploy lại rồi xem kết quả |
| Trang cũ còn hoạt động | Làm bài, xem lời giải và bấm Làm lại ở trang chủ |

`npx vitest run` tự động kiểm tra các điểm trên ở phía máy chủ, trừ việc deploy lại.

Kho Git không chứa mật khẩu thật hay dữ liệu nhân viên. Các tệp `.env*` và `.dev.vars*` đã được `.gitignore` loại trừ, trừ tệp ví dụ.
