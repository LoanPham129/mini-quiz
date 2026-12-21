# Mini Quiz

Website trắc nghiệm 3 câu, máy chủ chấm điểm, chạy trên Cloudflare Workers.
三道单选题的答题网站，由后端判分，部署在 Cloudflare Workers。

**Website / 网址:** https://mini-quiz.loanpham129.workers.dev

## Chức năng / 功能

- `GET /api/questions`: chỉ trả về mã câu hỏi, nội dung và các lựa chọn, không có đáp án.
- `POST /api/grade`: nhận bài làm, chấm ở máy chủ, trả về điểm và giải thích câu sai.
- Mỗi câu 1 điểm. Nếu còn câu trống, trang nhắc người dùng trả lời đủ.
- v2: nút **Làm lại** xóa lựa chọn, điểm, giải thích và lời nhắc cũ.

| Tệp | Nội dung |
|---|---|
| `src/index.js` | API, câu hỏi, đáp án và chấm điểm |
| `public/index.html` | Giao diện bằng HTML/CSS/JS thuần |
| `test/index.spec.js` | Kiểm tra tự động cho API |
| `wrangler.jsonc` | Cấu hình Cloudflare |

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

```
npx wrangler dev
```

Mở địa chỉ hiện trong Terminal, thường là http://localhost:8787. Nhấn `Ctrl+C` để dừng.

Chạy kiểm tra tự động:

```
npx vitest run
```

## Triển khai / 部署

Cần một tài khoản Cloudflare miễn phí đã xác minh email.

```
npx wrangler login
npx wrangler deploy
```

Lần đầu, Wrangler có thể hỏi tên miền phụ `workers.dev`. Nếu muốn dùng Chrome thay cho trình duyệt mặc định, chạy `npx wrangler login --browser=false` rồi dán link vào Chrome.

## Kiểm chứng gợi ý của Claude / 如何验证 Claude 的建议

Claude viết code và hướng dẫn các bước. Câu hỏi và đáp án đúng do tôi đưa ra, Claude thêm đáp án nhiễu và phần giải thích. Các gợi ý được kiểm chứng bằng cách chạy thật:

| Điều cần kiểm chứng | Cách kiểm chứng | Kết quả |
|---|---|---|
| API không lộ đáp án | F12 → Network → `questions` → Response | Chỉ có `id`, `text`, `options` |
| Đúng hết được điểm tối đa | Chọn B, A, C | 3/3 |
| Sai một câu mất 1 điểm | Chọn sai một câu rồi nộp | 2/3 và hiện giải thích |
| Nhắc khi bỏ trống | Nộp khi chưa trả lời | HTTP 400 và hiện lời nhắc |
| Nút Làm lại | Nộp bài rồi bấm **Làm lại** | Lựa chọn và kết quả cũ bị xóa |
| API từ chối dữ liệu sai | `npx vitest run` | 8/8 bài kiểm tra đạt |
| Bản trên mạng hoạt động | Mở link bằng cửa sổ ẩn danh, thử lại | Giống bản chạy trên máy |

Lỗi đã gặp và cách xử lý:

- `wrangler dev` không khởi động (mã `0xC0000135`): máy thiếu Visual C++ Runtime, cài xong thì chạy được.
- `Could not detect a directory containing static files`: chạy `deploy` sai thư mục, cần vào `mini-quiz` trước.
- `ERR_SSL_VERSION_OR_CIPHER_MISMATCH` ngay sau lần deploy đầu: tên miền phụ mới chưa sẵn sàng, đợi vài phút thì mở được.

Kho Git không chứa khóa bí mật. Các tệp `.env*` và `.dev.vars*` đã được `.gitignore` loại trừ.
