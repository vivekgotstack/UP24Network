package com.up24.news.publication.internal;

import com.up24.news.publication.Publication;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.util.UUID;

@RestController
class NewspaperController {
    private static final String DESK = "/api/admin/publication/newspaper";
    private static final String STAFF = "@access.hasAny('ADMIN','EDITOR')";
    private final DailyNewspaper newspaper;
    private final Publication publication;

    NewspaperController(DailyNewspaper newspaper, Publication publication) {
        this.newspaper = newspaper;
        this.publication = publication;
    }

    record Status(boolean enabled, DailyNewspaper.Issue issue) {}

    @GetMapping(DESK)
    @PreAuthorize(STAFF)
    Status status() {
        return new Status(publication.settings().showNewspaper(), newspaper.issue());
    }

    @PutMapping(value = DESK + "/{expected}", consumes = MediaType.APPLICATION_PDF_VALUE)
    @PreAuthorize(STAFF)
    Status upload(@PathVariable String expected, HttpServletRequest request) throws IOException {
        if (request.getContentLengthLong() > DailyNewspaper.MAX_BYTES)
            throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE, "Choose a PDF up to 12 MiB.");
        newspaper.publish(expected, request.getInputStream());
        return status();
    }

    @DeleteMapping(DESK + "/{id}")
    @PreAuthorize(STAFF)
    Status remove(@PathVariable UUID id) {
        newspaper.remove(id);
        return status();
    }

    @GetMapping("/media/newspaper")
    ResponseEntity<DailyNewspaper.Issue> current() {
        var issue = newspaper.issue();
        if (issue == null || !publication.settings().showNewspaper())
            return ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build();
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(issue);
    }

    @GetMapping(value = "/media/newspaper/{id}/{number}.jpg", produces = MediaType.IMAGE_JPEG_VALUE)
    ResponseEntity<byte[]> page(@PathVariable UUID id, @PathVariable int number) {
        var bytes = newspaper.page(id, number);
        if (!publication.settings().showNewspaper()) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(bytes);
    }
}
