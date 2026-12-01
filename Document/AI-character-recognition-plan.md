# Kế hoạch nhận diện và hướng dẫn luyện ký tự VSL qua camera

## 1. Mục tiêu và giới hạn

Đây là nhận diện ký tự ngôn ngữ ký hiệu bằng thị giác máy tính, không phải OCR đọc chữ viết trong ảnh.

Hai chế độ:
- Khám phá: người dùng tạo ký hiệu, hệ thống trả ký tự dự đoán hoặc chưa xác định.
- Luyện tập: chọn ký tự mục tiêu, xem mẫu, thực hiện trước camera, nhận đánh giá và hướng dẫn sửa.

MVP: 5–10 ký tự tĩnh được người am hiểu VSL xác nhận, một người trong khung hình, ánh sáng đủ, một lần đánh giá theo nút chụp. Chỉ chọn ký tự có thể phân biệt từ thông tin bàn tay mà pipeline thực sự thu được. Chưa nhận diện từ/câu liên tục; ký tự có chuyển động được triển khai bằng chuỗi video ở giai đoạn sau. Không dùng nhãn ASL thay thế VSL.

## 2. Hiện trạng project

- FE/src/screens/AICameraScreen.js: giao diện camera, chưa có camera thật; nút chụp báo chưa hỗ trợ.
- FE/src/components/HandLandmarksSVG.js: tọa độ khớp vẽ cứng, cần nhận dữ liệu động.
- FE/src/api/apiClient.js: đã có apiSubmitPractice nhưng client tự gửi predictedLabel/confidence/isCorrect.
- BE: có Sign, PracticeAttempt, LearningProgress và cập nhật XP; chưa có inference AI.
- Admin: có CRUD ký hiệu, có thể mở rộng cấu hình ký tự được AI hỗ trợ.
- Xác thực hiện dùng userId làm token, các API ghi thực hành/tiến độ đang permitAll và có fallback user đầu tiên. Phải sửa trước khi dùng dữ liệu học thật.
- Gradle wrapper thiếu JAR; cần khôi phục để build tái lập.

## 3. Kiến trúc MVP được chọn

FE Expo camera -> Spring Boot xác thực/giới hạn upload -> AI service Python FastAPI -> MediaPipe Hand Landmarker -> chuẩn hóa/đặc trưng -> classifier + bộ đánh giá động tác -> Spring Boot lưu lượt học -> FE hiển thị.

AI service nằm trong thư mục AI/ mới, giao tiếp nội bộ với BE; FE không nhận hoặc giữ khóa dịch vụ AI. Spring Boot giữ vai trò quản lý phiên, nội dung, quyền và điểm. Python phụ trách ảnh, landmark, mô hình và phản hồi kỹ thuật. MediaPipe phát hiện bàn tay và 21 điểm khớp mỗi tay; không tự hiểu bảng ký tự VSL.

MVP dùng expo-camera để xem trước và chụp ảnh theo nút. Không giả định expo-camera cung cấp pipeline xử lý mọi frame cho MediaPipe. Khi cần realtime native, làm thử nghiệm tích hợp MediaPipe/native frame processing trên development build trước khi chốt thư viện. Web có adapter MediaPipe Tasks Vision riêng nếu cần.

Không gửi ảnh full-resolution liên tục. Nén/resize ảnh, giới hạn dung lượng, timeout, một request đánh giá tại một thời điểm. Nếu cần quay clip cho ký tự động, bổ sung giao thức riêng sau khi đo được hiệu năng.

## 4. Pipeline nhận diện

1. Kiểm tra ảnh hợp lệ, dung lượng, hướng ảnh; xử lý metadata xoay.
2. Phát hiện tay, số tay, độ tin cậy theo dõi, tay trái/phải; trả trạng thái riêng nếu không đủ dữ liệu.
3. Chuẩn hóa landmark theo cổ tay và kích thước bàn tay; giữ đặc trưng hướng lòng bàn tay nếu cần phân biệt ký tự. Không loại bỏ thông tin hướng một cách mù quáng.
4. Tạo đặc trưng góc khớp, khoảng cách tương đối, độ duỗi ngón, quan hệ giữa các ngón và hướng bàn tay.
5. Baseline classifier nhỏ: so sánh SVM/Random Forest/MLP trên tập kiểm thử trước khi chọn. Không cần mô hình ngôn ngữ lớn ở bước đầu.
6. Trả dự đoán top-k và trạng thái unknown khi ngoài bộ ký tự hoặc không đủ chắc chắn. Ngưỡng hiệu chỉnh từ validation, không cố định tùy ý theo cảm giác.
7. Đánh giá tư thế mục tiêu bằng quy tắc đã được kiểm chứng; trả phản hồi nếu đủ bằng chứng.

Confidence là độ tin cậy dự đoán; qualityScore là điểm tư thế; isCorrect là kết quả chính sách luyện tập. Không gán confidence * 100 thành điểm chất lượng động tác.

## 5. Cơ chế hướng dẫn sửa

Mỗi ký tự hỗ trợ có phiên bản rubric: số tay, tay thực hiện, trạng thái ngón, góc/quan hệ khớp, hướng lòng bàn tay và điều kiện quan sát được. Khoảng chấp nhận phải dựa trên nhiều mẫu hợp lệ và người hướng dẫn VSL xác nhận.

Ví dụ mã lỗi: INDEX_NOT_EXTENDED, THUMB_POSITION_MISMATCH, HAND_OUT_OF_FRAME. FE ánh xạ sang câu ngắn và tô màu khớp tương ứng. Đây chỉ là ví dụ cấu trúc, chưa phải quy tắc của ký tự VSL cụ thể.

Ưu tiên chất lượng đầu vào trước: không thấy tay -> nhắc đưa tay vào khung; che khuất -> nhắc xoay lại; chỉ khi landmark đáng tin mới sửa tư thế. Không kết luận hướng xoay chính xác từ góc nhìn không đủ bằng chứng. Với ký tự cần vị trí tương đối khuôn mặt/thân người, thêm landmark pose/face hoặc loại khỏi MVP.

Hiển thị tối đa 1–2 lỗi ưu tiên mỗi lần. Nếu không nhận diện được, nói chưa xác định, không tự chọn ký tự gần nhất rồi chấm sai.

## 6. Dữ liệu và đánh giá mô hình

- Chốt bảng ký tự, biến thể vùng miền và quy ước tay trước khi thu dữ liệu.
- Video/ảnh chuẩn do người am hiểu VSL kiểm chứng; thay video demo hiện có.
- Thu theo người tham gia, buổi quay, thiết bị, góc nhìn, khoảng cách, nền và ánh sáng. Có chấp thuận sử dụng dữ liệu.
- Mốc thử nghiệm ban đầu: 10–20 người, nhiều buổi/người; quy mô cuối cùng phụ thuộc learning curve. Không coi đây là bảo đảm đủ dữ liệu.
- Thu cả lớp khác/unknown, không có tay, tay chuyển tiếp và các lỗi thao tác có chủ đích, gắn nhãn riêng.
- Chia train/validation/test theo người; không để các frame cùng clip rơi vào cả train và test.
- Đo macro-F1, precision/recall từng ký tự, confusion matrix, false acceptance của ký tự sai/unknown và độ trễ p50/p95.
- Đánh giá phản hồi sửa động tác riêng: người hướng dẫn xác nhận lời sửa đúng và người học có cải thiện sau sửa hay không.
- Mỗi model lưu version, nhãn hỗ trợ, preprocessing version và báo cáo đánh giá.

## 7. API đề xuất

GET /api/v1/recognition/capabilities: danh sách ký tự hỗ trợ, phiên bản, giới hạn ảnh.

POST /api/v1/recognition/predict, multipart image: chế độ khám phá; không cộng XP.

POST /api/v1/practice-sessions, JSON targetSignId: BE tạo phiên luyện gắn với người dùng đã xác thực và model/rubric version.

POST /api/v1/practice-sessions/{id}/evaluate, multipart image + clientAttemptId: BE gọi AI, lưu kết quả và áp dụng thưởng một lần theo chính sách. Khóa duy nhất sessionId/clientAttemptId tránh double tap/retry ghi trùng. Giới hạn số lượt và chính sách thưởng theo ký tự/ngày cần được quy định rõ.

GET /api/v1/practice-sessions/{id}: xem kết quả/lịch sử của chính mình.

Response có status (recognized/unknown/no_hand/poor_quality/unsupported), predictedSignId nullable, confidence nullable, qualityScore nullable, passed nullable, feedback[], landmarks nếu hiển thị cần, modelVersion, rubricVersion, attemptId. Lỗi không có tay không bị ép thành kết quả nhận diện sai.

Client chỉ gửi ảnh và định danh phiên; không quyết định nhãn, đúng/sai, XP. Endpoint /signs/{id}/practice cũ phải đóng hoặc chuyển sang nội bộ; endpoint cập nhật progress cũng không được phép nâng mastery/XP tùy ý từ client.

AI service có /health và API inference nội bộ; kiểm tra phản hồi sai schema, timeout và phiên bản không khớp. AI lỗi thì hiển thị thử lại, không ghi điểm giả hoặc thưởng XP.

## 8. Thay đổi CSDL

Tiếp tục dùng SIGNS cho nội dung ký tự; thêm code ổn định và loại ký tự nếu cần. Không nhân bản nội dung học trong bảng chữ cái riêng.

- sign_recognition_profiles: sign_id, model_label, gesture_type (static/dynamic), expected_hand_count, rubric_json, rubric_version, enabled. Có thể hỗ trợ nhiều phiên bản sau.
- practice_sessions: id, user_id, target_sign_id, mode, model_version, rubric_version, status, created_at, completed_at.
- Mở rộng practice_attempts: session_id, client_attempt_id, status, predicted_sign_id nullable, quality_score nullable, feedback_json, model_version, rubric_version, latency_ms. Điều chỉnh nullability sign_id/predicted_label/is_correct theo thiết kế; chế độ khám phá MVP không lưu vào bảng này.
- Nếu lưu cấp thưởng, cần ledger/khóa duy nhất đủ để bảo đảm chính sách thưởng và xử lý request đồng thời trong transaction.

Dùng migration PostgreSQL có version; không chạy script DROP TABLE để nâng cấp dữ liệu. Không lưu video/ảnh mặc định. Nếu cần lưu mẫu lỗi để cải thiện model, có chấp thuận riêng, thời hạn xóa, quyền truy cập và storage private.

## 9. Các file/module cần thay đổi

FE:
- package.json, app.json: expo-camera đúng SDK và quyền camera.
- AICameraScreen.js: preview, xin quyền, chọn chế độ, chụp, loading, retry, kết quả.
- HandLandmarksSVG.js: nhận landmarks và mã khớp lỗi; ánh xạ rotation/crop/mirror để overlay khớp camera.
- src/services/camera/: adapter và biến đổi tọa độ, tách web/native nếu cần.
- src/api/apiClient.js: hỗ trợ FormData, không tự đặt Content-Type JSON cho multipart, thêm API phiên luyện; bỏ dữ liệu kết luận tự gửi.
- SignDetailScreen/LessonDetailScreen: chỉ mở luyện AI khi ký tự được hỗ trợ.

BE:
- RecognitionController, PracticeSessionController, RecognitionService, AiInferenceClient.
- DTO request/response rõ kiểu; cấu hình AI_URL/timeout từ môi trường.
- Sửa SecurityConfig, TokenAuthenticationFilter, AuthServiceImpl và resolveUser trước khi mở tính năng.
- Sửa SignServiceImpl để kết quả đã được BE kiểm chứng mới cập nhật LearningProgress/XP.
- Entity/repository phiên luyện, migration, giới hạn upload và request.

AI/ mới:
- app/main.py; api/; services/landmarks.py, preprocessing.py, classifier.py, feedback.py.
- training/ gồm trích đặc trưng, chia dữ liệu theo người, huấn luyện, đánh giá.
- models/manifest.json và artifact được version hóa; tests/ với mẫu kiểm thử được phép dùng; dependency lock và hướng dẫn chạy.
- Dataset lớn và media cá nhân không commit vào Git.

Admin:
- Mở rộng form ký hiệu: code, hỗ trợ AI, kiểu static/dynamic, mẫu chuẩn và rubric/version.
- Monitoring: số lượt hợp lệ, unknown/no_hand, độ trễ, phiên bản mô hình. Không gọi confidence trung bình là accuracy; accuracy cần ground truth.

## 10. Lộ trình và tiêu chí hoàn thành

Ước lượng sơ bộ 6–8 tuần cho MVP có dữ liệu, với năng lực FE/BE và ML làm việc song song; không phải cam kết trước khi biết nhân lực và dữ liệu.

G0 — Nền tảng và chốt phạm vi (3–5 ngày): sửa build/auth, chốt 5–10 ký tự và mẫu VSL chuẩn, hợp đồng API, thử camera trên máy thật. Hoàn thành khi build chạy lại được và API ghi dữ liệu bắt buộc xác thực đúng người.

G1 — Camera và đánh giá end-to-end (4–6 ngày): ảnh thật từ Expo -> BE -> AI MediaPipe -> overlay landmark động. Hoàn thành khi xử lý được từ chối quyền, không thấy tay, mạng lỗi và không ghi kết quả AI giả.

G2 — Dữ liệu và nhận diện baseline (1–2 tuần, có thể lâu hơn nếu chưa có người mẫu): thu/gắn nhãn, huấn luyện, hiệu chỉnh unknown, đánh giá trên người chưa xuất hiện trong train. Chỉ tích hợp model đạt tiêu chí đã thống nhất.

G3 — Hướng dẫn sửa và lưu tiến độ (1–2 tuần): rubric được xác nhận, feedback theo ngón/khớp, phiên luyện, XP idempotent. Hoàn thành khi retry không thưởng trùng và AI lỗi không làm thay đổi mastery.

G4 — Kiểm thử và demo (1 tuần): nhiều thiết bị/người, ánh sáng/nền, đo độ trễ, kiểm tra quyền và tải, cập nhật Admin/tài liệu. Chuẩn bị bộ demo và công bố danh sách giới hạn thực tế.

Mốc nghiệm thu đề xuất, cần xác nhận sau baseline: macro-F1 >= 0.90 trên bộ ký tự giới hạn, recall mỗi lớp >= 0.85; false acceptance <= 5% trên tập âm đã định nghĩa; p95 một lần đánh giá <= 1.5 giây trong cấu hình thiết bị/mạng được ghi rõ; không chấp nhận dữ liệu kết luận từ client; hướng dẫn sửa được người hướng dẫn xác nhận. Đây là mục tiêu, chưa phải kết quả đạt được.

## 11. Giai đoạn sau MVP

- Realtime: lấy landmark trên thiết bị, làm mượt và yêu cầu tư thế ổn định trước khi chốt; đo camera FPS riêng với inference FPS. Nếu dùng landmark client cho gợi ý, tách khỏi đường chấm chính thức vì client vẫn có thể sửa dữ liệu.
- Ký tự động: clip có timestamp, kiểm tra đầu/cuối động tác, mô hình chuỗi; không dùng classifier ảnh đơn để kết luận chuyển động đúng.
- Từ/câu VSL: bổ sung thông tin hai tay, cơ thể, khuôn mặt và dữ liệu riêng; là phạm vi tiếp theo, không coi như tự động có khi nhận diện được chữ cái.

## 12. Tài liệu kỹ thuật tham khảo

- MediaPipe Hand Landmarker: https://developers.google.com/edge/mediapipe/solutions/vision/hand_landmarker
- Expo Camera: https://docs.expo.dev/versions/latest/sdk/camera/
- MediaPipe Gesture Recognizer: https://developers.google.com/edge/api/mediapipe/java/com/google/mediapipe/tasks/vision/gesturerecognizer/GestureRecognizer

Kế hoạch được lập dựa trên mã nguồn hiện có; chưa triển khai hoặc huấn luyện model.
