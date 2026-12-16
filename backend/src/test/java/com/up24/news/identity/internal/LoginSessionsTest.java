package com.up24.news.identity.internal;

import com.up24.news.identity.Accounts.Account;
import com.up24.news.identity.Accounts.Role;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.BDDMockito.given;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;

class LoginSessionsTest {
    @ParameterizedTest
    @CsvSource({"1, 5", "168, 168"})
    void stepUpGrantsFiveHoursAndRetiresThePreviousLogin(long remainingHours, long expectedHours) {
        var now = Instant.parse("2026-12-16T12:00:00Z");
        var clock = Clock.fixed(now, ZoneOffset.UTC);
        var store = mock(LoginSessionStore.class);
        var issuer = mock(AccessTokenIssuer.class);
        var sessions = new LoginSessions(store, mock(AccountRepository.class), issuer, clock);
        var account = new Account(UUID.randomUUID(), "editor@example.test", "Editor", Role.EDITOR);
        var sessionId = UUID.randomUUID();
        var expiry = now.plus(Duration.ofHours(remainingHours));
        given(store.lockActive(sessionId, now))
                .willReturn(Optional.of(new LoginSessionStore.Session(sessionId, account.id(), expiry, null, null)));

        var verified = sessions.stepUp(sessionId, account).orElseThrow();

        assertThat(verified.sessionId()).isNotEqualTo(sessionId);
        assertThat(verified.sessionExpiresAt()).isEqualTo(now.plus(Duration.ofHours(expectedHours)));
        verify(store).create(verified.sessionId(), account.id(), now, verified.sessionExpiresAt(),
                LoginSessions.digest(verified.refresh()));
        verify(store).verify(verified.sessionId(), Role.EDITOR.name(), now.plus(Duration.ofHours(5)));
        verify(issuer).issue(account, verified.sessionId(), now, now.plus(Duration.ofMinutes(5)));
        verify(store).revoke(sessionId, now);
    }
}
