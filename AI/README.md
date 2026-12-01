# VietSign: nhận diện và luyện ký tự qua ảnh camera

Đã có camera Expo, API Spring Boot, phiên luyện lưu PostgreSQL, service MediaPipe, classifier baseline bằng mẫu landmark, rubric góc khớp, công cụ trích dữ liệu và đánh giá. Đây là bản đánh giá **ảnh tĩnh, một bàn tay**. Chưa có bộ dữ liệu/model VSL đã kiểm chứng đi kèm; không tự tạo dự đoán khi thiếu model. Chưa cộng XP/mastery từ chức năng mới và chưa có giao diện quản lý model trên Admin.

## 1. AI service (Python 3.12)

Từ thư mục gốc:

```bash
python3.12 -m venv AI/.venv
AI/.venv/bin/pip install -r AI/requirements.txt
cd AI
export AI_SERVICE_KEY='YOUR_RANDOM_SECRET_AT_LEAST_32_CHARACTERS'
.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8001
```

Có thể dùng `.venv/bin/uvicorn` khi đang ở `AI/`. Service mặc định chỉ bind localhost. Đặt cùng `AI_SERVICE_KEY` trong backend; không đưa khóa này vào FE. Biến `.env.example` là mẫu, không tự được Python/Spring nạp.

Tải file **Hand Landmarker task bundle** từ tài liệu MediaPipe chính thức, đặt tại `AI/models/hand_landmarker.task`. Có thể đổi bằng `HAND_LANDMARKER_PATH`. Tải từ thư mục `AI/`:

```bash
curl --fail --location --output models/hand_landmarker.task \
  https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task
```

Nguồn: https://developers.google.com/edge/mediapipe/solutions/vision/hand_landmarker

- Thiếu task: trả `landmarker_unavailable`.
- Có task, thiếu `models/vsl.json`: phát hiện/vẽ được landmark, trả `model_unavailable`.
- Có model hợp lệ: nhận diện nhãn hỗ trợ; chưa có rubric thì không kết luận đạt tư thế.
- `confidence` và `qualityScore` để null vì baseline khoảng cách chưa được hiệu chỉnh xác suất/điểm chất lượng.

`GET /health` cho biết hai model đã sẵn sàng hay chưa. Ảnh được xử lý trong bộ nhớ và không lưu xuống disk.

## 2. Backend

Dùng PostgreSQL phát triển riêng. Backend hiện có DataInitializer ghi dữ liệu mẫu khi boot; **không dùng DB production để thử**.

Bảng mới (`recognition_sessions`, `quiz_sessions`) được **Flyway tự tạo khi backend khởi động**, không cần chạy psql hay `DDL_AUTO=update`. DB đã có sẵn bảng từ `VSL.sql` được ghi mốc version 1; chỉ các file `db/migration/V*.sql` mới hơn được chạy, mỗi file một lần (lịch sử lưu ở bảng `flyway_schema_history`). Migration dùng `CREATE TABLE IF NOT EXISTS`, nên DB đã tạo bảng thủ công trước đó vẫn chạy được. DB trống hoàn toàn vẫn cần nạp `VSL.sql` trước. Tắt bằng `FLYWAY_ENABLED=false`. Thay đổi schema sau này: thêm file `V<ngày>__mo_ta.sql` mới, không sửa file đã chạy, không dùng DROP TABLE.

Thiết lập các biến DB_URL, DB_USERNAME, DB_PASSWORD theo `BE/.env.example`, sau đó:

```bash
export AI_URL=http://127.0.0.1:8001
export AI_SERVICE_KEY='SAME_SECRET_AS_AI'
export AUTH_TOKEN_SECRET='ANOTHER_RANDOM_SECRET_AT_LEAST_32_CHARACTERS'
cd BE
bash ./gradlew bootRun
```

Token mới có chữ ký HMAC-SHA256 và hạn 8 giờ; phiên cũ dạng ID cần đăng nhập lại. Nếu không đặt AUTH_TOKEN_SECRET, backend sinh khóa tạm và phiên hết hiệu lực khi restart. Đây không phải JWT và chưa có refresh/revocation endpoint. Mật khẩu legacy của repo chưa được migrate trong thay đổi này.

API mới:

| API | Quyền | Công dụng |
|---|---|---|
| GET /api/v1/recognition/capabilities | Public | Kiểm tra khả năng và ký tự hỗ trợ |
| POST /api/v1/recognition/predict | Đăng nhập | Multipart `image`, nhận diện tự do |
| POST /api/v1/practice-sessions | Đăng nhập | JSON `targetSignId` |
| POST /api/v1/practice-sessions/{id}/evaluate?clientAttemptId={UUID} | Chủ phiên | Multipart `image` |
| GET /api/v1/practice-sessions/{id} | Chủ phiên | Lịch sử kết quả phiên |
| POST /api/v1/quizzes | Đăng nhập | JSON `{topicId?, questionCount?, includeCamera?}`, tạo quiz |
| GET /api/v1/quizzes/{id} | Chủ quiz | Trạng thái quiz (đáp án chỉ lộ sau khi trả lời) |
| POST /api/v1/quizzes/{id}/questions/{index}/answer | Chủ quiz | `{optionId}`, `{practiceSessionId}` hoặc `{skip:true}` |
| POST /api/v1/quizzes/{id}/complete | Chủ quiz | Nộp bài, lưu vào quiz_attempts |
| GET /api/v1/quizzes/history | Đăng nhập | 20 lần làm quiz gần nhất |

Quiz do server tạo và chấm; client không gửi điểm. Có 4 dạng câu: xem video/hình chọn nghĩa, xem từ chọn hình, đọc mô tả đoán ký hiệu, và **thực hiện ký hiệu trước camera**. Câu camera chỉ xuất hiện với ký hiệu mà AI service báo hỗ trợ (`supportedSignIds`); được chấm từ một phiên luyện tạo sau khi bắt đầu quiz, đúng ký hiệu và chưa dùng cho câu khác. Không thấy tay thì chụp lại; model chưa chấm được thì câu đó không tính điểm. Câu chưa trả lời tính sai. Quiz hết hạn trả lời sau 2 giờ. Chưa cộng XP từ quiz.

Mỗi phiên chốt một ảnh; phiên chưa đánh giá hết hạn sau 30 phút. Gửi lại cùng clientAttemptId trả kết quả đã lưu; ID khác trên phiên đã chốt trả 409. AI timeout/lỗi không chốt phiên. Các kết quả `no_hand`/`unknown` được lưu để xem lại; chụp ảnh khác cần phiên mới. Result JSON được lưu trong recognition_sessions, tách khỏi practice_attempts cũ để dữ liệu chẩn đoán chưa được kiểm chứng không làm sai thống kê thành tích.

API POST `/signs/{id}/practice` cũ trả 410 vì tin dữ liệu đúng/sai từ client. API profile/dashboard và POST signs bắt buộc xác thực. Chưa thay toàn bộ cơ chế tiến độ thủ công cũ; chỉ kết quả của luồng mới không được tự nâng mastery/XP.

## 3. Frontend

```bash
cd FE
npm install
# .env của Expo hoặc export trước khi chạy:
export EXPO_PUBLIC_API_URL=http://YOUR_COMPUTER_LAN_IP:5228/api/v1
npm start
```

Thư viện camera: https://docs.expo.dev/versions/latest/sdk/camera/

Điện thoại phải truy cập được địa chỉ backend. Trình duyệt dùng HTTPS hoặc localhost để được quyền camera. Native build cần build lại sau khi thêm plugin camera.

- Đăng nhập lại sau khi cập nhật backend.
- Mở tab Luyện AI cho nhận diện tự do.
- Hoặc mở chi tiết ký tự -> luyện AI để dùng mục tiêu.
- Chụp sau đếm ngược, xem landmark trên **ảnh đã chụp**, không phải skeleton realtime.
- Gửi lại cùng ảnh khi lỗi mạng; Chụp lại để bắt đầu lượt khác.

Overlay dùng kích thước ảnh gốc và phép scale contain; không áp tọa độ ảnh chụp lên preview bị crop. Bản hiện tại chưa bật flash hoặc xử lý video realtime.

## 4. Xây bộ model VSL thật

1. Chốt ký tự và biến thể VSL với người hướng dẫn. Chuẩn bị ảnh mẫu thực sự đúng, thay video demo trong repo.
2. Xin chấp thuận sử dụng dữ liệu; chia người thực hiện thành train/validation/test riêng biệt.
3. Tạo `data/index.json`, đường dẫn ảnh tương đối với file index:

```json
[
  {"image":"p01/a.jpg","signId":1,"personId":"p01","split":"train"},
  {"image":"p02/a.jpg","signId":1,"personId":"p02","split":"validation"},
  {"image":"p03/a.jpg","signId":1,"personId":"p03","split":"test"}
]
```

signId phải trùng SIGNS trên DB đang chạy. Ví dụ không khẳng định ID 1 hiện là chữ A. Mẫu âm ngoài bộ ký tự có signId null.

### Cách khuyến nghị: thu mẫu bằng webcam + MLP

Ý tưởng dựa trên [Kazuhito00/hand-gesture-recognition-using-mediapipe](https://github.com/Kazuhito00/hand-gesture-recognition-using-mediapipe) (Apache-2.0), viết lại theo định dạng dữ liệu của repo này. Từ `AI/`:

```bash
.venv/bin/pip install -r requirements-train.txt
cp models/config.example.json models/config.json   # sửa signId, nameVi, handedness cho đúng DB
# Mỗi người một personId và CHỈ một split. Bấm 1..9 chọn ký tự, 0 = mẫu âm, SPACE ghi/dừng, u hoàn tác, q lưu.
.venv/bin/python -m training.collect --config models/config.json --person p01 --split train --out data/samples.json
.venv/bin/python -m training.collect --config models/config.json --person p05 --split validation --out data/samples.json
.venv/bin/python -m training.train_mlp data/samples.json models/config.json models/vsl.json
.venv/bin/python -m training.evaluate data/samples.json models/vsl.json validation
```

- Mẫu âm (phím 0: tay thả lỏng, ký tự ngoài bộ, tay đang chuyển) giúp model trả `unknown` thay vì đoán bừa.
- Nhãn Left/Right hiển thị trên màn hình là nhãn MediaPipe trên ảnh **không lật**, có thể ngược với tay thật. Đặt `handedness` trong config theo nhãn trên màn hình; công cụ từ chối khung hình sai tay.
- Ảnh webcam khác ảnh điện thoại; nên thu thêm ảnh từ điện thoại và trích bằng `extract_landmarks` (bên dưới) vào cùng `samples.json`.
- MLP trả `confidence` là xác suất softmax. Chỉnh `minConfidence`/`minMargin` trong config dựa vào validation, train lại, chỉ chạy `test` một lần ở cuối. `vsl.json` là JSON trọng số thuần, service không cần scikit-learn và không nạp pickle.

### Cách cũ: ảnh có sẵn + prototype

```bash
.venv/bin/python -m training.extract_landmarks data/index.json models/hand_landmarker.task data/samples.json
# Sao chép config.example.json thành config của bạn, thay nhãn, ID và ngưỡng.
.venv/bin/python -m training.build_prototypes data/samples.json models/config.json models/vsl.json
.venv/bin/python -m training.evaluate data/samples.json models/vsl.json validation
.venv/bin/python -m training.evaluate data/samples.json models/vsl.json test
```

Ngưỡng maxDistance/minMargin/minConfidence trong config.example.json chỉ minh họa, **chưa được hiệu chỉnh**. Hiệu chỉnh bằng validation, báo cáo test sau cùng. Mọi prototype được lấy từ train. Công cụ từ chối người xuất hiện ở nhiều split. Baseline giữ nguyên hướng bàn tay; cần thu cả tay trái/phải và góc nhìn hợp lệ. Không tự mirror mọi mẫu vì có thể mất thông tin phân biệt.

Mỗi class có thể thêm rules sau khi được chuyên gia xác nhận, ví dụ cấu trúc (không đại diện ký tự cụ thể):

```json
{"code":"INDEX_NOT_EXTENDED","message":"Hãy duỗi thêm ngón trỏ","landmarkIds":[5,6,7],"minDegrees":150,"maxDegrees":180}
```

Đây chỉ đánh giá góc khớp quan sát được. Chưa đánh giá hướng lòng bàn tay, vị trí so với mặt/thân người hoặc chuyển động. `passed=true` chỉ có nghĩa đạt rubric đã cấu hình, không bảo đảm đúng toàn bộ VSL. Restart AI sau khi thay model. Dataset, file task và model huấn luyện không commit vào Git.

## 5. Kiểm thử

Từ thư mục gốc:

```bash
AI/.venv/bin/pip install -r AI/requirements-dev.txt
PYTHONPATH=AI AI/.venv/bin/python -m unittest discover -s AI/tests -v
cd BE
bash ./gradlew test --tests 'com.example.demo.recognition.*' --tests 'com.example.demo.shared.auth.*' --tests 'com.example.demo.service.AuthServiceTest'
```

Không chạy full test mặc định với DB thật: DbTest/contextLoads của repo vẫn phụ thuộc môi trường DB.

Các phần còn cần trước khi phát hành: dữ liệu/model VSL được kiểm chứng, test thiết bị thật, quy tắc tư thế được xác nhận, rate limit/gateway, theo dõi chất lượng, chính sách lưu/xóa lịch sử, Admin quản lý model và chính sách XP/mastery đã nghiệm thu.

## Trạng thái kiểm tra tại lần triển khai

- Backend compile và 10 unit test: thành công.
- Python: 12 test thành công, gồm API upload/xác thực và xử lý landmark; detector được mock trong test API.
- Expo: xuất bundle web và Android thành công; chưa thử camera trên thiết bị thật.
- Đã tải task Hand Landmarker chính thức vào máy phát triển (file được gitignore).
- Cài toàn bộ dependency ML bị dừng vì ổ đĩa báo hết dung lượng; virtualenv cài dở đã được xóa. Cần đủ dung lượng rồi chạy lại bước cài requirements trước khi chạy AI thật.
- Chưa chạy migration hoặc khởi động backend với DB từ xa; chưa có model/dataset VSL được kiểm chứng.
