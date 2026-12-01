package com.example.demo.controller;

import com.example.demo.dto.request.user.ChangePasswordRequest;
import com.example.demo.dto.response.user.UserResponse;
import com.example.demo.service.ProfileService;
import com.example.demo.shared.response.CommonResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.util.Map;

@RestController
@RequestMapping("/api/v1/me")
@RequiredArgsConstructor
@Tag(name = "Hồ sơ của tôi", description = "Ảnh đại diện, đổi mật khẩu, huy hiệu (cần đăng nhập)")
public class ProfileController {

    private final ProfileService profileService;

    private static String email(Authentication auth) {
        return auth != null ? auth.getName() : null;
    }

    @PostMapping(value = "/avatar", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @Operation(summary = "Đổi ảnh đại diện (JPG/PNG/WEBP/GIF, tối đa 5MB)")
    public ResponseEntity<CommonResponse<UserResponse>> uploadAvatar(@RequestParam("file") MultipartFile file,
                                                                    Authentication authentication) {
        return ResponseEntity.ok(CommonResponse.success(
                profileService.updateAvatar(email(authentication), file), "Đã cập nhật ảnh đại diện"));
    }

    @PostMapping("/password")
    @Operation(summary = "Đổi mật khẩu")
    public ResponseEntity<CommonResponse<Void>> changePassword(@Valid @RequestBody ChangePasswordRequest request,
                                                               Authentication authentication) {
        profileService.changePassword(email(authentication), request);
        return ResponseEntity.ok(CommonResponse.success(null, "Đổi mật khẩu thành công"));
    }

    @GetMapping("/achievements")
    @Operation(summary = "Huy hiệu & cột mốc tính từ dữ liệu học thật")
    public ResponseEntity<CommonResponse<Map<String, Object>>> achievements(Authentication authentication) {
        return ResponseEntity.ok(CommonResponse.success(
                profileService.achievements(email(authentication)), "Lấy huy hiệu thành công"));
    }
}
