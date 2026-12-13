-- ════════════════════════════════════════════════════════════════
-- Migration (PostgreSQL): Cấu hình hệ thống do Admin chỉnh (trang Hệ thống)
--   Trước đây lưu trong bộ nhớ Backend nên mất khi khởi động lại.
--   Chỉ lưu khoá đã được Admin đổi; khoá chưa có dòng nào dùng giá trị mặc định trong SystemConfigService.
-- Chạy lại nhiều lần an toàn: bảng tạo IF NOT EXISTS, không seed dữ liệu.
-- ════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS system_configs (
    config_key    VARCHAR(64) PRIMARY KEY,
    config_value  NUMERIC(12, 4) NOT NULL,
    updated_at    TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);
