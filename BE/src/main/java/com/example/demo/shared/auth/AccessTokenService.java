package com.example.demo.shared.auth;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.Base64;

/** Signed, expiring bearer token. No raw user IDs are accepted. */
@Service
public class AccessTokenService {
    private final byte[] secret;
    public AccessTokenService(@Value("${smr.auth.token-secret:}") String configured) {
        if (configured.isBlank()) {
            secret = new byte[32]; new SecureRandom().nextBytes(secret);
        } else {
            if (configured.length() < 32) throw new IllegalArgumentException("AUTH_TOKEN_SECRET must have at least 32 characters");
            secret = configured.getBytes(StandardCharsets.UTF_8);
        }
    }
    public String issue(Long id) {
        String payload = id + ":" + Instant.now().plusSeconds(28800).getEpochSecond();
        String encoded = Base64.getUrlEncoder().withoutPadding().encodeToString(payload.getBytes(StandardCharsets.UTF_8));
        return encoded + "." + Base64.getUrlEncoder().withoutPadding().encodeToString(sign(encoded));
    }
    public Long verify(String token) {
        try {
            String[] parts = token.split("\\.", -1);
            if (parts.length != 2 || !MessageDigest.isEqual(sign(parts[0]), Base64.getUrlDecoder().decode(parts[1]))) return null;
            String[] payload = new String(Base64.getUrlDecoder().decode(parts[0]), StandardCharsets.UTF_8).split(":");
            if (payload.length != 2 || Long.parseLong(payload[1]) <= Instant.now().getEpochSecond()) return null;
            return Long.valueOf(payload[0]);
        } catch (IllegalArgumentException ex) { return null; }
    }
    private byte[] sign(String value) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret, "HmacSHA256"));
            return mac.doFinal(value.getBytes(StandardCharsets.UTF_8));
        } catch (java.security.GeneralSecurityException ex) { throw new IllegalStateException(ex); }
    }
}
