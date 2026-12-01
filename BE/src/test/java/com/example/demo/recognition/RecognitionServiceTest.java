package com.example.demo.recognition;

import com.example.demo.entities.User;
import com.example.demo.repository.*;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.*;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.web.server.ResponseStatusException;
import java.time.Instant;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class RecognitionServiceTest {
    @Mock AiInferenceClient ai;
    @Mock PracticeSessionRepository sessions;
    @Mock UserRepository users;
    @Mock SignRepository signs;
    RecognitionService service;
    PracticeSession session;
    UUID attempt;
    MockMultipartFile image;
    @BeforeEach void setup() {
        service = new RecognitionService(ai,sessions,users,signs,new ObjectMapper());
        session = new PracticeSession(); session.setId(UUID.randomUUID()); session.setUserId(2L);
        session.setTargetSignId(5L); session.setCreatedAt(Instant.now());
        attempt = UUID.randomUUID();
        image = new MockMultipartFile("image","test.jpg","image/jpeg", new byte[]{1,2});
        when(users.findByEmail("student")).thenReturn(Optional.of(User.builder().userId(2L).status(true).build()));
        when(sessions.findOwnedForUpdate(session.getId(),2L)).thenReturn(Optional.of(session));
    }
    @Test void replayReturnsStoredResultWithoutSecondInference() {
        var result = new RecognitionResult("no_hand",null,null,null,null,null,List.of(),List.of(),null,null);
        when(ai.predict(any(),eq(5L))).thenReturn(result);
        assertEquals(result,service.evaluate("student",session.getId(),attempt,image));
        assertEquals(result,service.evaluate("student",session.getId(),attempt,image));
        verify(ai,times(1)).predict(any(),eq(5L));
        verify(sessions,times(1)).save(session);
    }
    @Test void completedSessionRejectsDifferentAttempt() {
        session.setClientAttemptId(UUID.randomUUID()); session.setResultJson("{}");
        var ex = assertThrows(ResponseStatusException.class, () -> service.evaluate("student",session.getId(),attempt,image));
        assertEquals(409,ex.getStatusCode().value()); verifyNoInteractions(ai);
    }
    @Test void anotherUsersSessionIsNotVisible() {
        when(sessions.findOwnedForUpdate(session.getId(),2L)).thenReturn(Optional.empty());
        var ex = assertThrows(ResponseStatusException.class, () -> service.evaluate("student",session.getId(),attempt,image));
        assertEquals(404,ex.getStatusCode().value()); verifyNoInteractions(ai);
    }
    @Test void expiredSessionDoesNotInfer() {
        session.setCreatedAt(Instant.now().minusSeconds(1801));
        var ex = assertThrows(ResponseStatusException.class, () -> service.evaluate("student",session.getId(),attempt,image));
        assertEquals(410,ex.getStatusCode().value()); verifyNoInteractions(ai);
    }
    @Test void aiFailureDoesNotStoreResult() {
        when(ai.predict(any(),eq(5L))).thenThrow(new ResponseStatusException(org.springframework.http.HttpStatus.SERVICE_UNAVAILABLE));
        assertThrows(ResponseStatusException.class, () -> service.evaluate("student",session.getId(),attempt,image));
        assertNull(session.getResultJson()); verify(sessions,never()).save(any());
    }
}
