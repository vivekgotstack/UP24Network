package com.up24.news.media.internal;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import software.amazon.awssdk.core.exception.SdkServiceException;
import java.io.IOException;

/** Rechecks ownership after commit so a concurrent re-upload cannot lose its file. */
@Service
class UnusedMediaCleanup {
    private static final Logger log=LoggerFactory.getLogger(UnusedMediaCleanup.class);
    private final MediaStore media;
    private final BinaryStorage storage;
    private final MediaCacheInvalidation cache;
    UnusedMediaCleanup(MediaStore media,BinaryStorage storage,MediaCacheInvalidation cache) {
        this.media=media;this.storage=storage;this.cache=cache;
    }
    @Transactional(propagation=Propagation.REQUIRES_NEW)
    public void removeIfUnreferenced(String id) {
        media.lockQuota();
        var active=media.location(id);
        for(var deletion:media.dueDeletions(id)) {
            if(active.filter(deletion.location()::equals).isPresent()) { media.completedDeletion(deletion);continue; }
            if(media.copyInProgress(deletion.location())) continue;
            String stage="storage";
            try {
                if (!deletion.objectDeleted()) {
                    storage.delete(deletion.location());
                    media.objectDeleted(deletion);
                }
                stage="CloudFront invalidation";
                cache.invalidate(deletion.location(),"image-delete-"+deletion.token());
                media.completedDeletion(deletion);
                log.info("Removed unused image asset={} backend={}",id,deletion.location().backend());
            }
            catch(IOException|RuntimeException exception) {
                media.failedDeletion(deletion);
                log.warn("Image removal will retry asset={} backend={} stage={} attempt={} reason={}",
                        id,deletion.location().backend(),stage,deletion.attempts()+1,failureReason(exception));
            }
        }
    }

    static String failureReason(Throwable exception) {
        for (var cause=exception;cause!=null;cause=cause.getCause()) {
            if (cause instanceof SdkServiceException sdk)
                return sdk.getClass().getSimpleName()+" HTTP "+sdk.statusCode();
        }
        return exception.getClass().getSimpleName();
    }
}
