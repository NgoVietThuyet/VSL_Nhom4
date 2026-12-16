# VietSign – Hệ thống học và luyện tập Ngôn ngữ Ký hiệu Việt Nam

Bài tập lớn học phần **Tương tác người – máy**, Nhóm 4, Trường Đại học Công nghệ – ĐHQGHN.

VietSign giúp người học Ngôn ngữ Ký hiệu Việt Nam (VSL) học ký hiệu theo chủ đề, làm quiz và **luyện tập trước camera**. Khi người học giơ tay, hệ thống nhận ra ký tự đang làm và báo đã đúng với ký tự đang luyện hay chưa. Việc nhận diện chạy ngay trong trình duyệt, ảnh camera không gửi lên máy chủ.

## Tính năng chính

- Học theo cấu trúc chủ đề → bài học → ký hiệu. Mỗi ký hiệu có video mẫu, mô tả và các bước thực hiện.
- Nhận diện trực tiếp 25 ký tự tĩnh của bảng chữ cái ngón tay (23 chữ cái, dấu mũ, dấu râu), có hai chế độ: *Nhận diện tự do* và *Luyện theo mẫu*.
- Hai loại quiz: bộ đề do quản trị viên soạn, và quiz ngẫu nhiên do máy chủ sinh và chấm. Quiz ngẫu nhiên có câu hỏi yêu cầu làm ký hiệu trước camera.
- Lưu tiến độ học, điểm kinh nghiệm (XP), cấp độ và chuỗi ngày học.
- Trang quản trị: quản lý nội dung, bộ đề và người dùng, cấu hình XP và điểm đạt, dashboard thống kê.

## Kiến trúc

| Thành phần | Thư mục | Công nghệ | Cổng |
|---|---|---|---|
| Ứng dụng học viên (web, điện thoại) | `FE/` | Expo, React Native | 8081 |
| Trang quản trị | `Admin/` | Angular 20, ng-zorro-antd | 4300 |
| Backend | `BE/` | Spring Boot 3.4 (Java 21), PostgreSQL, Flyway | 5228 |
| Dịch vụ AI | `AI/` | FastAPI, MediaPipe (Python 3.12) | 8001 |

Có hai đường nhận diện:
- **Nhận diện trực tiếp** chạy trong trình duyệt, dùng MediaPipe Hand Landmarker và ResNet18 dạng ONNX qua onnxruntime-web. Tệp mô hình nằm ở `FE/public/models/`.
- **Đường chụp ảnh** gửi ảnh qua backend sang dịch vụ AI. Đường này dùng cho câu hỏi camera trong quiz và cho bản điện thoại.

> Mô hình ResNet18 lấy từ [kimcuongdev/vsl-alphabet-regcognition](https://github.com/kimcuongdev/vsl-alphabet-regcognition). Dự án này không ghi giấy phép, nên mô hình chỉ được dùng cho mục đích học tập và trình diễn.

## Yêu cầu môi trường

- JDK 21
- Node.js 20 trở lên và npm
- Python 3.12 (chỉ cần nếu chạy dịch vụ AI)
- Một cơ sở dữ liệu PostgreSQL
- Chrome hoặc Edge bản mới. Trình duyệt chỉ cho dùng camera khi trang chạy trên `localhost` hoặc HTTPS.

## Cài đặt và chạy

### 1. Lấy mã nguồn

```bash
git clone https://github.com/NgoVietThuyet/VSL_Nhom4.git
cd VSL_Nhom4
```

### 2. Cơ sở dữ liệu

Tạo một CSDL PostgreSQL trống rồi nạp lược đồ gốc **một lần**:

```bash
psql "postgresql://<user>:<password>@<host>:5432/<db>" -f BE/src/main/resources/VSL.sql
```

Các bảng còn lại do Flyway tự tạo khi backend khởi động (thư mục `BE/src/main/resources/db/migration`). Không cần chạy thêm SQL thủ công.

### 3. Backend (cổng 5228)

Đặt các biến môi trường theo mẫu `BE/.env.example`:

```bash
export DB_URL='jdbc:postgresql://<host>:5432/<db>'
export DB_USERNAME='<user>'
export DB_PASSWORD='<password>'
export AUTH_TOKEN_SECRET='<chuỗi ngẫu nhiên, tối thiểu 32 ký tự>'
export AI_URL='http://127.0.0.1:8001'
export AI_SERVICE_KEY='<khóa dùng chung với dịch vụ AI, tối thiểu 32 ký tự>'
export CORS_ALLOWED_ORIGINS='http://localhost:8081,http://localhost:4300'

cd BE
./gradlew bootRun        # Windows: gradlew.bat bootRun
```

Lần khởi động đầu tiên, backend nạp dữ liệu mẫu và chạy các migration. Tài liệu API (Swagger) xem tại http://localhost:5228/swagger-ui.html.

### 4. Dịch vụ AI (cổng 8001, không bắt buộc)

Chỉ cần bước này nếu dùng câu hỏi camera trong quiz hoặc nhận diện trên điện thoại. Nhận diện trực tiếp trên web không cần dịch vụ này.

```bash
python3.12 -m venv AI/.venv
AI/.venv/bin/pip install -r AI/requirements.txt
cd AI
curl -L -o models/hand_landmarker.task \
  https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task
export AI_SERVICE_KEY='<cùng khóa với backend>'
.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8001
```

Xem thêm `AI/README.md` để biết cách thu mẫu và huấn luyện bộ phân loại phía máy chủ.

### 5. Ứng dụng học viên (cổng 8081)

```bash
cd FE
npm install
export EXPO_PUBLIC_API_URL=http://localhost:5228/api/v1
npx expo start --web
```

Mở http://localhost:8081, đăng nhập, vào tab **Luyện AI** và cho phép trình duyệt dùng camera. Lần đầu mở, trình duyệt sẽ tải mô hình khoảng 45 MB.

Chạy trên điện thoại:
- Chạy `npx expo start` rồi quét mã QR bằng ứng dụng Expo Go.
- Thay `localhost` trong `EXPO_PUBLIC_API_URL` bằng địa chỉ IP mạng LAN của máy đang chạy backend.

Có thể tắt tính năng Luyện AI bằng `EXPO_PUBLIC_FEATURE_AI_CAMERA=false`, không cần sửa mã.

### 6. Trang quản trị (cổng 4300)

```bash
cd Admin
npm install
npm start
```

Mở http://localhost:4300.

### Tài khoản mẫu

Backend tự tạo các tài khoản sau khi khởi động:

| Vai trò | Tài khoản | Mật khẩu |
|---|---|---|
| Quản trị viên | `admin` | `admin@123` |
| Học viên | `minhanh.vsl@gmail.com` | `123456` |

Các tài khoản này chỉ để chạy thử. Không dùng trên môi trường thật.

## Kiểm thử

```bash
# Backend: quiz, nhận diện, XP, xác thực, migration (dùng PostgreSQL tạm, không đụng CSDL thật)
cd BE
./gradlew test --tests 'com.example.demo.quiz.*' --tests 'com.example.demo.recognition.*' \
  --tests 'com.example.demo.service.*' --tests 'com.example.demo.shared.auth.*' \
  --tests 'com.example.demo.MigrationTest'

# Dịch vụ AI
cd ..
AI/.venv/bin/pip install -r AI/requirements-dev.txt
PYTHONPATH=AI AI/.venv/bin/python -m unittest discover -s AI/tests -v
```

Không chạy toàn bộ `./gradlew test`, vì `DbTest` và `contextLoads` cần kết nối tới CSDL thật.

## Cấu trúc thư mục

```
VSL_Nhom4/
├── BE/        Backend Spring Boot; lược đồ gốc VSL.sql và migration Flyway trong src/main/resources
├── FE/        Ứng dụng học viên Expo; mô hình ONNX trong public/models
├── Admin/     Trang quản trị Angular
├── AI/        Dịch vụ FastAPI (app/), công cụ huấn luyện (training/), xuất ONNX (tools/), kiểm thử (tests/)
└── Document/  Tài liệu phạm vi, kế hoạch, thiết kế CSDL
```

## Thành viên

| Họ và tên | Vai trò |
|---|---|
| Ngọ Viết Thuyết | Trưởng nhóm, Backend |
| Nguyễn Minh Phúc | Frontend, Quản trị |
| Lý Đức Tú | Thiết kế giao diện, Nội dung, Báo cáo |
| Trần Duy Hưng | AI, Tích hợp |

Giảng viên hướng dẫn: TS. Ngô Thị Duyên.
