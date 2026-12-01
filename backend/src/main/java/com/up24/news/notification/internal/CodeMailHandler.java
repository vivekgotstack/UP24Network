package com.up24.news.notification.internal;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.up24.news.jobs.JobHandler;
import com.up24.news.jobs.PermanentJobFailure;
import org.springframework.stereotype.Component;
import java.time.Clock;
import java.util.UUID;

@Component
class CodeMailHandler implements JobHandler {
    private final MailTransport transport;
    private final ObjectMapper json;
    private final Clock clock;
    private final BrandedMail brandedMail;
    CodeMailHandler(MailTransport transport, ObjectMapper json, Clock clock, BrandedMail brandedMail) {
        this.transport = transport;
        this.json = json;
        this.clock = clock;
        this.brandedMail = brandedMail;
    }
    @Override public String type() { return CodeMail.TYPE; }
    @Override public void execute(UUID id,JsonNode payload) throws Exception {
        var mail=json.treeToValue(payload,CodeMail.class);
        if(mail.recipient()==null || mail.recipient().length()>254 || mail.code()==null || !mail.code().matches("[0-9]{6}") || mail.expiresAt()==null)
            throw new PermanentJobFailure();
        if(!clock.instant().isBefore(mail.expiresAt())) return;
        transport.deliver(id, brandedMail.code(mail.recipient(), mail.code(), mail.expiresAt(), mail.recovery()));
    }
}
