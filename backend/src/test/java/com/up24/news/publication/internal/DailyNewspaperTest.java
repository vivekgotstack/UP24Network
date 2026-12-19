package com.up24.news.publication.internal;

import org.junit.jupiter.api.Test;
import org.springframework.scheduling.TaskScheduler;
import org.springframework.web.server.ResponseStatusException;

import java.io.ByteArrayInputStream;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

class DailyNewspaperTest {
    private final Clock clock = mock(Clock.class);
    private final TaskScheduler scheduler = mock(TaskScheduler.class);
    private final NewspaperRenderer renderer = mock(NewspaperRenderer.class);
    private final DailyNewspaper paper = new DailyNewspaper(renderer, clock, scheduler);
    private final Instant now = Instant.parse("2026-01-01T18:29:00Z");

    @Test void expiryIsExactly24HoursEvenWhenTheSchedulerIsLate() throws Exception {
        when(clock.instant()).thenReturn(now);
        when(renderer.render(any())).thenReturn(List.of(new byte[]{42}));
        var issue = paper.publish("new", new ByteArrayInputStream(new byte[1]));
        var expiry = now.plus(Duration.ofHours(24));
        assertThat(issue.expiresAt()).isEqualTo(expiry);
        verify(scheduler).schedule(any(Runnable.class), eq(expiry));
        when(clock.instant()).thenReturn(expiry.minusMillis(1));
        assertThat(paper.page(issue.id(), 1)).containsExactly(42);
        assertThatThrownBy(() -> paper.page(issue.id(), 2)).isInstanceOf(ResponseStatusException.class);
        when(clock.instant()).thenReturn(expiry);
        assertThat(paper.issue()).isNull();
        assertThatThrownBy(() -> paper.page(issue.id(), 1)).isInstanceOf(ResponseStatusException.class);
    }

    @Test void failedOrStaleUpdatesAndOldTimersCannotEraseTheCurrentIssue() throws Exception {
        when(clock.instant()).thenReturn(now);
        when(renderer.render(any())).thenReturn(List.of(new byte[]{1}))
                .thenThrow(new IllegalArgumentException()).thenReturn(List.of(new byte[]{2}));
        var first = paper.publish("new", new ByteArrayInputStream(new byte[1]));
        var timer = org.mockito.ArgumentCaptor.forClass(Runnable.class);
        verify(scheduler).schedule(timer.capture(), eq(first.expiresAt()));
        String id = first.id().toString();
        assertThatThrownBy(() -> paper.publish(id, new ByteArrayInputStream(new byte[1])))
                .isInstanceOf(IllegalArgumentException.class);
        assertThat(paper.issue()).isEqualTo(first);
        var second = paper.publish(id, new ByteArrayInputStream(new byte[1]));
        timer.getValue().run();
        assertThatThrownBy(() -> paper.remove(first.id())).isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(() -> paper.publish(id, new ByteArrayInputStream(new byte[1])))
                .isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(() -> paper.page(first.id(), 1)).isInstanceOf(ResponseStatusException.class);
        assertThat(paper.page(second.id(), 1)).containsExactly(2);
        paper.remove(second.id());
        assertThat(paper.issue()).isNull();
    }
}
