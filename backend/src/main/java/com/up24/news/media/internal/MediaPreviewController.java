package com.up24.news.media.internal;

import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

import java.io.IOException;
import java.net.HttpURLConnection;
import java.net.URI;
import java.nio.file.Files;
import java.time.Duration;
import java.util.UUID;
import java.util.concurrent.Semaphore;

/** JPEG previews for public, validated uploads. Resolve the asset before consulting the cache. */
@RestController
class MediaPreviewController {
    private final MediaStore catalogue;
    private final BinaryStorage images;
    private final VideoService videos;
    private final VideoProcessor processor;
    private final Semaphore workers = new Semaphore(2);
    private final Cache<String, byte[]> previews = Caffeine.newBuilder()
            .maximumWeight(8 * 1024 * 1024)
            .weigher((String key, byte[] jpeg) -> jpeg.length)
            .expireAfterAccess(Duration.ofHours(1)).build();

    MediaPreviewController(MediaStore catalogue, BinaryStorage images, VideoService videos, VideoProcessor processor) {
        this.catalogue = catalogue;
        this.images = images;
        this.videos = videos;
        this.processor = processor;
    }

    @GetMapping("/media/{id:[a-f0-9]{64}}.jpg")
    ResponseEntity<byte[]> photo(@PathVariable String id) throws IOException {
        var location = catalogue.location(id).orElseThrow(() ->
                new MediaProblem(MediaProblem.Reason.MISSING, "Photograph not found."));
        return preview(id, images.delivery(location), false);
    }

    @GetMapping("/media/videos/{id}.jpg")
    ResponseEntity<byte[]> poster(@PathVariable UUID id) {
        return preview(id.toString(), videos.delivery(id), true);
    }

    private ResponseEntity<byte[]> preview(String id, BinaryStorage.Delivery source, boolean video) {
        if (source.file() != null && !Files.isRegularFile(source.file())) return ResponseEntity.notFound().build();
        var jpeg = previews.get(id, key -> render(source, video));
        return ResponseEntity.ok().contentType(MediaType.IMAGE_JPEG)
                .cacheControl(CacheControl.maxAge(Duration.ofDays(1)).cachePublic()).body(jpeg);
    }

    private byte[] render(BinaryStorage.Delivery source, boolean video) {
        if (!workers.tryAcquire()) throw new MediaProblem(MediaProblem.Reason.STORAGE, "Preview service busy.");
        try {
            if (source.file() != null) return processor.preview(source.file(), video);
            var temporary = Files.createTempFile("news-preview-", video ? ".mp4" : ".webp");
            try {
                Files.write(temporary, readPrefix(source.redirect()));
                return processor.preview(temporary, video);
            } finally {
                Files.deleteIfExists(temporary);
            }
        } catch (Exception failure) {
            if (failure instanceof InterruptedException) Thread.currentThread().interrupt();
            throw new MediaProblem(MediaProblem.Reason.STORAGE, "Media preview unavailable.");
        } finally {
            workers.release();
        }
    }

    // Only storage supplies the URL. Photos fit in 2 MiB and our fast-start MP4s put the index first.
    private static byte[] readPrefix(URI address) throws IOException {
        if (!"https".equals(address.getScheme())) throw new IOException("Invalid media origin.");
        int limit = 2 * 1024 * 1024;
        var connection = (HttpURLConnection) address.toURL().openConnection();
        connection.setInstanceFollowRedirects(false);
        connection.setConnectTimeout(2000);
        connection.setReadTimeout(3000);
        connection.setRequestProperty("Range", "bytes=0-" + (limit - 1));
        try {
            int status = connection.getResponseCode();
            if (status != 206 && status != 200) throw new IOException("Media unavailable.");
            try (var input = connection.getInputStream()) {
                return input.readNBytes(limit);
            }
        } finally {
            connection.disconnect();
        }
    }
}
