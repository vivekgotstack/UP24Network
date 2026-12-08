package com.up24.news.media.internal;

import com.up24.news.media.MediaLibrary;
import java.util.Optional;
import java.util.UUID;
import java.util.List;
import java.time.Instant;

interface MediaStore {
    record Reservation(MediaLibrary.Asset asset,boolean inserted) {}
    record Deletion(String id,StorageLocation location,UUID token,boolean objectDeleted,int attempts) {
        Deletion(String id,StorageLocation location) { this(id,location,null,false,0); }
    }
    record TagChange(String id,StorageLocation location,boolean eligible,long version) {}
    record LocalImage(String id,StorageLocation location,int bytes,boolean eligible,long version) {}
    Optional<MediaLibrary.Asset> find(String id);
    Optional<MediaLibrary.Asset> lock(String id);
    MediaLibrary.Page list(int page,int size);
    void lockQuota();
    long usedBytes();
    Optional<StorageLocation> location(String id);
    Reservation reserve(MediaLibrary.Asset asset,UUID actor,long quotaBytes,StorageLocation location,boolean keepInLibrary);
    boolean keepInLibrary(String id);
    void markOrphan(String id);
    boolean orphanDue(String id);
    List<String> dueOrphans();
    void deferOrphan(String id);
    boolean copying(String id);
    List<Deletion> deletions(String id);
    List<Deletion> dueDeletions();
    List<Deletion> dueDeletions(String id);
    void objectDeleted(Deletion deletion);
    void completedDeletion(Deletion deletion);
    void failedDeletion(Deletion deletion);
    boolean eligibility(String id,long version,boolean eligible);
    List<TagChange> dueTags();
    void appliedTag(TagChange change);
    void failedTag(TagChange change);
    List<LocalImage> localImages(int size);
    boolean relocate(LocalImage image,StorageLocation destination);
    void queueDeletion(Deletion deletion,int bytes,Instant notBefore);
    boolean copyInProgress(StorageLocation location);
    void delete(String id);
}
