package com.up24.news.publication.internal;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.regex.Pattern;

/** Render only once, at publication. Neither the uploaded PDF nor its scripts reach readers. */
@Component
class NewspaperRenderer {
    private static final Pattern PAGES = Pattern.compile("(?m)^Pages:[ \\t]+([0-9]{1,9})[ \\t]*$");
    private static final int MAX_PAGES = 32;
    private static final int MAX_RENDERED = 48 * 1024 * 1024;

    List<byte[]> render(byte[] pdf) {
        if (pdf.length < 8 || !new String(pdf, 0, 5, StandardCharsets.US_ASCII).equals("%PDF-"))
            throw invalid();
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(48);
        String info = new String(run(pdf, deadline, 65536, "pdfinfo", "-"), StandardCharsets.UTF_8);
        var pages = PAGES.matcher(info);
        if (!pages.find() || info.matches("(?s).*\\bEncrypted:\\s+yes.*")) throw invalid();
        int count = Integer.parseInt(pages.group(1));
        if (count < 1 || count > MAX_PAGES)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Choose a newspaper with 1 to 32 pages.");
        var output = new ArrayList<byte[]>(count);
        int remaining = MAX_RENDERED;
        for (int page = 1; page <= count; page++) {
            byte[] image = run(pdf, deadline, Math.min(remaining, 8 * 1024 * 1024),
                    "pdftoppm", "-f", Integer.toString(page), "-singlefile", "-scale-to", "3600",
                    "-jpeg", "-jpegopt", "quality=86,progressive=y", "-");
            if (image.length < 4 || image[0] != (byte) 0xff || image[1] != (byte) 0xd8) throw invalid();
            remaining -= image.length;
            output.add(image);
        }
        return List.copyOf(output);
    }

    // Stdin and stdout are drained concurrently. No user-controlled filenames or disk archive.
    private byte[] run(byte[] pdf, long deadline, int limit, String... command) {
        Process process;
        try {
            var builder = new ProcessBuilder(command).redirectError(ProcessBuilder.Redirect.DISCARD);
            builder.environment().put("LC_ALL", "C");
            process = builder.start();
        } catch (IOException unavailable) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Newspaper rendering is unavailable.");
        }
        try (var tasks = Executors.newVirtualThreadPerTaskExecutor()) {
            try {
                var writer = tasks.submit(() -> {
                    try (var out = process.getOutputStream()) { out.write(pdf); }
                    return null;
                });
                var reader = tasks.submit(() -> {
                    try (var in = process.getInputStream()) { return in.readNBytes(limit + 1); }
                });
                byte[] bytes = reader.get(deadline - System.nanoTime(), TimeUnit.NANOSECONDS);
                if (bytes.length > limit)
                    throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE, "Reduce the PDF size or page count.");
                if (!process.waitFor(deadline - System.nanoTime(), TimeUnit.NANOSECONDS)) throw new TimeoutException();
                if (process.exitValue() != 0) throw invalid();
                writer.get(deadline - System.nanoTime(), TimeUnit.NANOSECONDS);
                return bytes;
            } finally {
                if (process.isAlive()) process.destroyForcibly();
            }
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Newspaper upload interrupted.");
        } catch (TimeoutException timeout) {
            throw new ResponseStatusException(HttpStatus.REQUEST_TIMEOUT, "Processing took too long. Try a smaller PDF.");
        } catch (ExecutionException failed) {
            throw invalid();
        }
    }

    private static ResponseStatusException invalid() {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, "Choose a valid, unencrypted PDF.");
    }
}
