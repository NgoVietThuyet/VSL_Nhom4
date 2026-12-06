-- Ký hiệu bảng chữ cái ngón tay cho chủ đề "Bảng chữ cái & Số đếm".
-- Khớp 25 lớp của mô hình nhận diện trực tiếp trên web (FE/public/models/vsl_alphabet.json):
-- 23 chữ cái + dấu mũ (^) + dấu râu (ơ, ư). Chạy lại an toàn: chỉ thêm cái còn thiếu.
DO $$
DECLARE
    t_id BIGINT;
    l_id BIGINT;
    letters TEXT[] := ARRAY['A','B','C','D','Đ','E','G','H','I','K','L','M','N','O','P','Q','R','S','T','U','V','X','Y'];
    w TEXT;
    i INT := 0;
BEGIN
    -- Bỏ qua nếu DB chưa có schema nội dung (ví dụ DB test tối giản)
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'topics' AND column_name = 'name')
       OR to_regclass('lessons') IS NULL
       OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'signs' AND column_name = 'name_vi') THEN
        RETURN;
    END IF;

    SELECT topic_id INTO t_id FROM topics
    WHERE name ILIKE 'Bảng chữ cái%' ORDER BY topic_id LIMIT 1;
    IF t_id IS NULL THEN
        RETURN;
    END IF;

    SELECT lesson_id INTO l_id FROM lessons WHERE topic_id = t_id AND title = 'Bảng chữ cái ngón tay' LIMIT 1;
    IF l_id IS NULL THEN
        INSERT INTO lessons (topic_id, title, description, objectives, difficulty, estimated_minutes,
                             display_order, is_active, created_at, created_by)
        VALUES (t_id, 'Bảng chữ cái ngón tay',
                'Đánh vần bằng một bàn tay: 23 chữ cái, dấu mũ và dấu râu.',
                'Làm đúng hình bàn tay cho từng chữ. Luyện với chế độ Trực tiếp trong Luyện AI để được nhận diện ngay.',
                1, 15,
                COALESCE((SELECT MAX(display_order) FROM lessons WHERE topic_id = t_id), 0) + 1,
                TRUE, CURRENT_TIMESTAMP, 'seed')
        RETURNING lesson_id INTO l_id;
    END IF;

    FOREACH w IN ARRAY letters || ARRAY['Dấu mũ (^)', 'Dấu râu (ơ, ư)'] LOOP
        i := i + 1;
        IF NOT EXISTS (SELECT 1 FROM signs WHERE topic_id = t_id AND name_vi = w) THEN
            INSERT INTO signs (topic_id, lesson_id, display_order, content_type, name_vi, description,
                               difficulty, is_active, created_at, created_by)
            VALUES (t_id, l_id, i, 'single', w,
                    CASE WHEN w LIKE 'Dấu%'
                         THEN w || ': ghép với chữ cái gốc để tạo chữ có dấu (ví dụ A + dấu mũ = Â).'
                         ELSE 'Chữ ' || w || ' trong bảng chữ cái ngón tay VSL, làm bằng một bàn tay.' END,
                    1, TRUE, CURRENT_TIMESTAMP, 'seed');
        END IF;
    END LOOP;
END $$;
