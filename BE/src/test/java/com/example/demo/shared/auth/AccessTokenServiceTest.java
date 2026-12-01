package com.example.demo.shared.auth;

import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class AccessTokenServiceTest {
    @Test void verifiesOnlySignedTokensFromSameKey() {
        var service = new AccessTokenService("a".repeat(32));
        String token = service.issue(10L);
        assertEquals(10L, service.verify(token));
        assertNull(service.verify("10"));
        assertNull(service.verify(token + "corrupt"));
        assertNull(new AccessTokenService("b".repeat(32)).verify(token));
        assertNull(service.verify("invalid.invalid"));
    }
}
