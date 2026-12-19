package com.up24.news.publication.internal;

import org.springframework.http.HttpStatus;
import org.springframework.scheduling.TaskScheduler;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.io.InputStream;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Semaphore;
import java.util.concurrent.atomic.AtomicReference;

@Service
class DailyNewspaper {
    static final int MAX_BYTES = 12 * 1024 * 1024;
    record Issue(UUID id, Instant publishedAt, Instant expiresAt, int pages) {}
    private record Edition(Issue issue, List<byte[]> images) {}
    private final AtomicReference<Edition> current = new AtomicReference<>();
    private final Semaphore rendering = new Semaphore(1);
    private final NewspaperRenderer renderer;
    private final Clock clock;
    private final TaskScheduler scheduler;

    DailyNewspaper(NewspaperRenderer renderer, Clock clock, TaskScheduler scheduler) {
        this.renderer = renderer;
        this.clock = clock;
        this.scheduler = scheduler;
    }

    private Edition active() {
        var edition = current.get();
        if (edition != null && !clock.instant().isBefore(edition.issue().expiresAt())) {
            current.compareAndSet(edition, null);
            return null;
        }
        return edition;
    }

    Issue issue() {
        var edition = active();
        return edition == null ? null : edition.issue();
    }

    byte[] page(UUID id, int number) {
        var edition = active();
        if (edition == null || !edition.issue().id().equals(id) || number < 1 || number > edition.images().size())
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        return edition.images().get(number - 1);
    }

    Issue publish(String expected, InputStream input) throws IOException {
        if (!rendering.tryAcquire())
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Another edition is being prepared. Try again shortly.");
        try {
            var previous = active();
            if (!expected.equals(previous == null ? "new" : previous.issue().id().toString())) throw changed();
            byte[] pdf = input.readNBytes(MAX_BYTES + 1);
            if (pdf.length > MAX_BYTES)
                throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE, "Choose a PDF up to 12 MiB.");
            var images = renderer.render(pdf);
            var now = clock.instant();
            var id = UUID.randomUUID();
            var issue = new Issue(id, now, now.plus(Duration.ofHours(24)), images.size());
            // Capture only the ID so replacing an edition immediately releases its images.
            scheduler.schedule(() -> current.updateAndGet(value ->
                    value != null && value.issue().id().equals(id) ? null : value), issue.expiresAt());
            if (!current.compareAndSet(previous, new Edition(issue, images))) throw changed();
            return issue;
        } finally {
            rendering.release();
        }
    }

    void remove(UUID id) {
        var previous = current.get();
        if (previous == null || !previous.issue().id().equals(id) || !current.compareAndSet(previous, null))
            throw changed();
    }

    private static ResponseStatusException changed() {
        return new ResponseStatusException(HttpStatus.CONFLICT, "The edition changed. Refresh before publishing again.");
    }
}
