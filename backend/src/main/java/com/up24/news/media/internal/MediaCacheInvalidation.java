package com.up24.news.media.internal;

import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import software.amazon.awssdk.services.cloudfront.CloudFrontClient;

@Component
class MediaCacheInvalidation {
    private final ObjectProvider<CloudFrontClient> cloud;
    private final String distributionId;

    MediaCacheInvalidation(ObjectProvider<CloudFrontClient> cloud,
                           @Value("${up24.media.cloudfront-distribution-id:}") String distributionId) {
        this.cloud=cloud;
        this.distributionId=distributionId.strip();
        if (!this.distributionId.isEmpty() && !this.distributionId.matches("[A-Z0-9]{1,32}"))
            throw new IllegalArgumentException("Set UP24_MEDIA_CLOUDFRONT_DISTRIBUTION_ID to a valid distribution ID.");
    }

    void invalidate(StorageLocation location,String reference) {
        if (!location.backend().equals("S3")) return;
        var client=cloud.getIfAvailable();
        if (distributionId.isEmpty() || client==null) throw new CloudFrontConfigurationMissing();
        client.createInvalidation(request -> request.distributionId(distributionId)
                .invalidationBatch(batch -> batch.callerReference(reference)
                        .paths(paths -> paths.quantity(1).items("/"+location.key()+"*"))));
    }

    private static class CloudFrontConfigurationMissing extends IllegalStateException {}
}
